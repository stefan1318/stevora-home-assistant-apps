package main

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"
	"time"
)

func TestVerifySignedHardwareTarget(t *testing.T) {
	for _, tc := range []struct {
		name        string
		compatible  string
		signatureOK bool
		want        error
	}{
		{"valid", "haos-rpi4-64", true, nil},
		{"bad-signature", "haos-rpi4-64", false, errSignature},
		{"wrong-board", "haos-generic-aarch64", true, errWrongTarget},
		{"missing-board", "", true, errRAUCStatus},
	} {
		t.Run(tc.name, func(t *testing.T) {
			got := verifyTarget(context.Background(), "trusted.pem", "candidate.raucb", func(_ context.Context, args ...string) ([]byte, error) {
				if args[0] == "status" {
					return []byte("RAUC_SYSTEM_COMPATIBLE='haos-rpi4-64'\nRAUC_SYSTEM_BOOTED_BOOTNAME='A'\n"), nil
				}
				if !tc.signatureOK {
					return nil, errors.New("CMS verification failed")
				}
				return []byte("RAUC_MF_COMPATIBLE='" + tc.compatible + "'\n"), nil
			})
			if !errors.Is(got, tc.want) {
				t.Fatalf("got %v, want %v", got, tc.want)
			}
		})
	}
}

func TestDownloadNeverStagesPartialOrUnverifiedBundles(t *testing.T) {
	contents := "synthetic release"
	const candidate = "stevora-os-lab-v1.1.2"
	const baseline = "stevora-os-lab-v1.1.1"
	for _, tc := range []struct {
		name, served string
		space        bool
		verify       error
		want         string
	}{
		{"success", contents, true, nil, ""},
		{"network-interruption", contents[:6], true, nil, "download_interrupted"},
		{"low-space", contents, false, nil, "insufficient_space"},
		{"changed-bytes", "synthetic Release", true, nil, "invalid_checksum"},
		{"invalid-signature", contents, true, errSignature, "invalid_signature"},
		{"wrong-target", contents, true, errWrongTarget, "wrong_target"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			const board = "rpi4_64"
			f := &releaseFeed{Board: board, Installed: baseline}
			state := loadUpdateState(t.TempDir())
			payload := []githubRelease{{Tag: candidate, Prerelease: true, Assets: []releaseAsset{{
				Name: "stevora-os-" + board + ".raucb", Size: int64(len(contents)),
				Digest: fmt.Sprintf("sha256:%x", sha256.Sum256([]byte(contents))),
			}}}}
			assetRequests := 0
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if r.URL.Path == "/feed" {
					_ = json.NewEncoder(w).Encode(payload)
					return
				}
				assetRequests++
				_, _ = w.Write([]byte(tc.served))
			}))
			defer server.Close()
			p := &releasePoller{feed: f, state: state, client: server.Client(), metadataURL: server.URL + "/feed",
				downloadURL: server.URL + "/assets", cert: func() string { return "test.pem" },
				space:  func(string, int64) bool { return tc.space },
				verify: func(context.Context, string, string) error { return tc.verify }}
			err := p.poll()
			if tc.want == "" {
				if err != nil || f.cachedIn(state.dir) != candidate {
					t.Fatalf("not staged: %v", err)
				}
				progress := state.read()
				if progress.Downloaded != int64(len(contents)) || progress.Total != progress.Downloaded {
					t.Fatalf("bad progress: %+v", progress)
				}
			} else if err == nil || err.Error() != tc.want || f.cachedIn(state.dir) != "" {
				t.Fatalf("got %v (staged %q), want %q", err, f.cachedIn(state.dir), tc.want)
			}
			if !tc.space && assetRequests != 0 {
				t.Fatal("download started without space")
			}
			if matches, _ := filepath.Glob(filepath.Join(state.dir, "*.part")); len(matches) != 0 {
				t.Fatal("partial files left behind")
			}
			if loadUpdateState(state.dir).read().LastCheck == nil {
				t.Fatal("successful feed check not persisted")
			}
		})
	}
}

func TestRecoveryHistoryAcrossBoots(t *testing.T) {
	const baseline = "stevora-os-lab-v1.1.1"
	const target = "stevora-os-lab-v1.1.2"
	dir := t.TempDir()
	now := time.Now().UTC()
	state := loadUpdateState(dir)
	if err := state.observeBoot(baseline, "boot-A1", now); err != nil {
		t.Fatal(err)
	}
	if err := state.mark(&pendingInstall{target, baseline, "boot-A1", "installing"}); err != nil {
		t.Fatal(err)
	}

	// Power disappears before RAUC can finish writing the inactive slot.
	state = loadUpdateState(dir)
	if err := state.observeBoot(baseline, "boot-A2", now); err != nil {
		t.Fatal(err)
	}
	if state.read().Pending != nil || state.read().History[1].Result != "previous_version_booted" {
		t.Fatal(state.read())
	}
	if err := state.mark(&pendingInstall{target, baseline, "boot-A2", "reboot_required"}); err != nil {
		t.Fatal(err)
	}
	// First boot of slot B, followed by a bootloader fallback to A.
	state = loadUpdateState(dir)
	if err := state.observeBoot(target, "boot-B1", now); err != nil {
		t.Fatal(err)
	}
	if err := state.observeBoot(baseline, "boot-A3", now); err != nil {
		t.Fatal(err)
	}
	if err := state.observeBoot(baseline, "boot-A3", now); err != nil {
		t.Fatal(err)
	}
	history := loadUpdateState(dir).read().History
	if len(history) != 4 || history[2].Result != "activated" || history[2].Release != target ||
		history[3].Result != "previous_version_booted" || history[3].Release != baseline {
		t.Fatal(history)
	}
}
