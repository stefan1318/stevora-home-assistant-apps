package main

import (
	"context"
	"encoding/json"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

const updateDir = "/mnt/data/stevora/update"

func publisherCert() string {
	for _, p := range []string{updateDir + "/publisher.pem", "/etc/stevora/publisher.pem"} {
		if file, err := os.Stat(p); err == nil && file.Mode().IsRegular() {
			return p
		}
	}
	return ""
}

// Core validates the caller on every request, including status reads.
func newUpdateHandler(core *url.URL) http.Handler {
	feed := readFeed()
	state := loadUpdateState(updateDir)
	boot, _ := os.ReadFile("/proc/sys/kernel/random/boot_id")
	bootID := strings.TrimSpace(string(boot))
	verify := func(ctx context.Context, cert, bundle string) error {
		return verifyTarget(ctx, cert, bundle, runRAUC)
	}
	poller := &releasePoller{
		feed: feed, state: state, client: &http.Client{Timeout: 45 * time.Minute},
		metadataURL: "https://api.github.com/repos/" + releaseRepo + "/releases?per_page=100",
		downloadURL: "https://github.com/" + releaseRepo + "/releases/download",
		cert:        publisherCert, space: enoughSpace, verify: verify,
	}
	if feed != nil {
		if err := state.observeBoot(feed.Installed, bootID, time.Now().UTC()); err != nil {
			state.transfer("error", "journal_error", "", 0, 0)
		}
		poller.cleanCache(bootID)
		go poller.monitor()
	}
	var install sync.Mutex
	client := http.Client{Timeout: 6 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		token := r.Header.Get("Authorization")
		if !strings.HasPrefix(token, "Bearer ") {
			http.Error(w, "Sign in", 401)
			return
		}
		auth, _ := http.NewRequestWithContext(r.Context(), "GET", core.ResolveReference(&url.URL{Path: "/api/stevora/native/admin"}).String(), nil)
		auth.Header.Set("Authorization", token)
		res, err := client.Do(auth)
		if err != nil {
			http.Error(w, "Core unavailable", 503)
			return
		}
		res.Body.Close()
		if res.StatusCode != 204 {
			http.Error(w, "Administrator required", 403)
			return
		}
		cert := publisherCert()
		statusFile := filepath.Join(updateDir, "status")
		last, _ := os.ReadFile(statusFile)
		status := "idle"
		if prefix := bootID + " "; strings.HasPrefix(string(last), prefix) {
			status = strings.TrimPrefix(string(last), prefix)
		}
		snapshot := state.read()
		if snapshot.Pending != nil && snapshot.Pending.BootID == bootID {
			status = snapshot.Pending.Phase
		}
		if r.Method == "GET" {
			snapshot.Pending = nil
			w.Header().Set("Content-Type", "application/json")
			channel, installed, board := "", "", ""
			if feed != nil {
				board = feed.Board
				channel = "Stable"
				if feed.tagPrefix() == labTagPrefix {
					channel = "LAB"
				}
				if feed.usesOfficialReleaseFeed() {
					installed = strings.TrimPrefix(feed.Installed, feed.tagPrefix())
				}
			}
			json.NewEncoder(w).Encode(struct {
				updateSnapshot
				Publisher bool   `json:"publisher_configured"`
				Status    string `json:"status"`
				Staged    string `json:"downloaded_release"`
				Manual    bool   `json:"manual_upload_allowed"`
				Installed string `json:"installed_version"`
				Channel   string `json:"channel"`
				Target    string `json:"target"`
			}{
				snapshot, cert != "", status, feed.cached(), !feed.usesOfficialReleaseFeed(), installed, channel, board,
			})
			return
		}
		if r.Method != "POST" {
			http.Error(w, "Method not allowed", 405)
			return
		}
		if r.URL.Query().Get("action") == "check" {
			if r.Header.Get("Origin") != requestOrigin(r) {
				http.Error(w, "Invalid origin", http.StatusBadRequest)
			} else if feed == nil {
				http.Error(w, "Release feed unavailable", http.StatusConflict)
			} else if !poller.start() {
				http.Error(w, "Check already in progress", http.StatusConflict)
			} else {
				w.WriteHeader(http.StatusAccepted)
			}
			return
		}
		staged := r.URL.Query().Get("release")
		if (staged == "" && r.Header.Get("Content-Type") != "application/octet-stream") || r.Header.Get("Origin") != requestOrigin(r) {
			http.Error(w, "Invalid upload", 400)
			return
		}
		if r.Header.Get("X-Stevora-Update-Approval") != "install" {
			http.Error(w, "Administrator must explicitly approve installation", http.StatusPreconditionRequired)
			return
		}
		if staged == "" && feed.usesOfficialReleaseFeed() {
			http.Error(w, "Select a newer official release from Update Center", http.StatusConflict)
			return
		}
		if cert == "" {
			http.Error(w, "Enroll the release publisher certificate on the host first", 409)
			return
		}
		if !install.TryLock() {
			http.Error(w, "Update already in progress", 409)
			return
		}
		defer install.Unlock()
		latest, _ := os.ReadFile(statusFile)
		pending := state.read().Pending
		if strings.TrimSpace(string(latest)) == bootID+" reboot_required" ||
			(pending != nil && pending.BootID == bootID && pending.Phase != "failed") {
			http.Error(w, "Restart the VM to activate the pending update", 409)
			return
		}
		var bundle string
		if staged != "" {
			if feed == nil || releaseNumber(staged) < 0 || staged != feed.cached() {
				http.Error(w, "Release no longer staged", 409)
				return
			}
			// Pin the approved file while the poller may replace its cache.
			bundle = filepath.Join(updateDir, "installing-release.raucb")
			os.Remove(bundle)
			if err = os.Link(feed.path(staged), bundle); err != nil {
				http.Error(w, "Refresh available releases", 409)
				return
			}
			defer os.Remove(bundle)
		} else {
			const maxSize = maxBundle
			if r.ContentLength <= 0 || r.ContentLength > maxSize {
				http.Error(w, "Invalid bundle size", 413)
				return
			}
			if err := os.MkdirAll(updateDir, 0700); err != nil {
				http.Error(w, "Cannot stage update", 500)
				return
			}
			if !enoughSpace(updateDir, r.ContentLength) {
				http.Error(w, "Insufficient staging space", 507)
				return
			}
			f, err := os.CreateTemp(updateDir, "upload-*.raucb")
			if err != nil {
				http.Error(w, "Cannot stage update", 500)
				return
			}
			defer os.Remove(f.Name())
			size, copyErr := io.Copy(f, http.MaxBytesReader(w, r.Body, maxSize))
			closeErr := f.Close()
			if copyErr != nil || closeErr != nil || size != r.ContentLength {
				http.Error(w, "Incomplete upload", 400)
				return
			}
			bundle = f.Name()
		}
		ctx, cancelVerify := context.WithTimeout(r.Context(), 2*time.Minute)
		err = verify(ctx, cert, bundle)
		cancelVerify()
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		source := ""
		if feed != nil {
			source = feed.Installed
		}
		if bootID == "" || state.mark(&pendingInstall{staged, source, bootID, "installing"}) != nil {
			http.Error(w, "Cannot persist update state", 500)
			return
		}
		installContext, cancel := context.WithTimeout(context.Background(), 30*time.Minute)
		defer cancel()
		if err = exec.CommandContext(installContext, "rauc", "install", bundle).Run(); err != nil {
			_ = state.mark(&pendingInstall{staged, source, bootID, "failed"})
			http.Error(w, "RAUC installation failed", 500)
			return
		}
		if state.mark(&pendingInstall{staged, source, bootID, "reboot_required"}) != nil {
			http.Error(w, "RAUC installed the update but could not persist the reboot status", 500)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
}

// requestOrigin protects administrative POST requests against cross-origin calls.
// A TLS-terminating reverse proxy may reach the gateway via HTTP; honor its
// X-Forwarded-Proto only when its source IP is explicitly configured as trusted.
// The proxy must preserve the public Host header. Never trust X-Forwarded-Host.
func requestOrigin(r *http.Request) string {
	scheme := "http"
	if r.TLS != nil {
		scheme = "https"
	} else if trustedUpdateProxy(r.RemoteAddr) {
		switch strings.ToLower(strings.TrimSpace(r.Header.Get("X-Forwarded-Proto"))) {
		case "http":
			scheme = "http"
		case "https":
			scheme = "https"
		}
	}
	return scheme + "://" + r.Host
}

// STEVORA_TRUSTED_PROXIES contains IPs or CIDRs for the reverse proxy only.
// The empty default intentionally ignores all forwarding headers.
func trustedUpdateProxy(remoteAddr string) bool {
	host, _, err := net.SplitHostPort(remoteAddr)
	if err != nil {
		return false
	}
	peer := net.ParseIP(host)
	if peer == nil {
		return false
	}
	for _, entry := range strings.Split(os.Getenv("STEVORA_TRUSTED_PROXIES"), ",") {
		entry = strings.TrimSpace(entry)
		if entry == "" {
			continue
		}
		if ip := net.ParseIP(entry); ip != nil && ip.Equal(peer) {
			return true
		}
		if _, cidr, err := net.ParseCIDR(entry); err == nil && cidr.Contains(peer) {
			return true
		}
	}
	return false
}
