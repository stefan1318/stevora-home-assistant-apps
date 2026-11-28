package main

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
)

const releaseRepo = "stefan1318/stevora-home-assistant-apps"
const maxBundle = 2 << 30

const labTagPrefix = "stevora-os-lab-v"
const stableTagPrefix = "stevora-os-v"

var releaseTag = regexp.MustCompile(`^stevora-os-v(0|[1-9][0-9]{0,5})\.(0|[1-9][0-9]{0,5})\.(0|[1-9][0-9]{0,5})$`)

func releaseNumber(tag string) int64 {
	if strings.HasPrefix(tag, labTagPrefix) {
		tag = stableTagPrefix + strings.TrimPrefix(tag, labTagPrefix)
	}
	parts := releaseTag.FindStringSubmatch(tag)
	if parts == nil {
		return -1
	}
	var result int64
	for _, part := range parts[1:] {
		n, _ := strconv.Atoi(part)
		result = result*1000000 + int64(n)
	}
	return result
}

type releaseAsset struct {
	Name   string
	Size   int64
	Digest string
}
type githubRelease struct {
	Tag        string `json:"tag_name"`
	Draft      bool
	Prerelease bool
	Assets     []releaseAsset
}
type releaseFeed struct {
	Board     string
	Installed string
}

func readFeed() *releaseFeed {
	raw, err := os.ReadFile("/usr/share/stevora-os/release-feed")
	if err != nil {
		return nil
	}
	items := strings.Fields(string(raw))
	if len(items) != 2 || releaseNumber(items[1]) < 0 {
		return nil
	}
	switch items[0] {
	case "ova", "generic_aarch64", "rpi4_64":
		return &releaseFeed{items[0], items[1]}
	}
	return nil
}

// Pre-release images retain local bundle enrollment. An official image only
// accepts staged releases selected against its installed STEVORA version.
func (f *releaseFeed) usesOfficialReleaseFeed() bool {
	return f != nil && releaseNumber(f.Installed) > 0
}

func (f *releaseFeed) tagPrefix() string {
	if strings.HasPrefix(f.Installed, labTagPrefix) {
		return labTagPrefix
	}
	return stableTagPrefix
}

func (f *releaseFeed) cached() string { return f.cachedIn(updateDir) }

func (f *releaseFeed) cachedIn(dir string) string {
	if f == nil {
		return ""
	}
	files, _ := filepath.Glob(filepath.Join(dir, f.Board+"-"+f.tagPrefix()+"*.raucb"))
	best := f.Installed
	for _, path := range files {
		tag := strings.TrimSuffix(strings.TrimPrefix(filepath.Base(path), f.Board+"-"), ".raucb")
		if releaseNumber(tag) > releaseNumber(best) {
			best = tag
		}
	}
	if best == f.Installed {
		return ""
	}
	return best
}
func (f *releaseFeed) path(tag string) string {
	return f.pathIn(updateDir, tag)
}
func (f *releaseFeed) pathIn(dir, tag string) string {
	return filepath.Join(dir, f.Board+"-"+tag+".raucb")
}

var releaseDigest = regexp.MustCompile(`^sha256:[0-9a-f]{64}$`)

func newest(releases []githubRelease, floor, name string) (string, releaseAsset) {
	best := floor
	var selected releaseAsset
	for _, r := range releases {
		lab := strings.HasPrefix(floor, labTagPrefix)
		if r.Draft || r.Prerelease != lab || strings.HasPrefix(r.Tag, labTagPrefix) != lab ||
			releaseNumber(r.Tag) <= releaseNumber(best) {
			continue
		}
		for _, a := range r.Assets {
			if a.Name == name && a.Size > 0 && a.Size <= maxBundle && releaseDigest.MatchString(a.Digest) {
				best, selected = r.Tag, a
				break
			}
		}
	}
	return best, selected
}

type releasePoller struct {
	feed        *releaseFeed
	state       *updateState
	client      *http.Client
	metadataURL string
	downloadURL string
	cert        func() string
	space       func(string, int64) bool
	verify      func(context.Context, string, string) error
	mu          sync.Mutex
}

func enoughSpace(dir string, bytes int64) bool {
	var disk syscall.Statfs_t
	return syscall.Statfs(dir, &disk) == nil && disk.Bavail*uint64(disk.Bsize) >= uint64(bytes)+(256<<20)
}

func (p *releasePoller) start() bool {
	if p.feed == nil || !p.mu.TryLock() {
		return false
	}
	p.state.transfer("checking", "", "", 0, 0)
	go func() {
		defer p.mu.Unlock()
		if err := p.poll(); err != nil {
			p.state.transfer("error", err.Error(), "", 0, 0)
			log.Printf("STEVORA release discovery: %v", err)
		}
	}()
	return true
}

func (p *releasePoller) poll() error {
	cert := p.cert()
	if cert == "" {
		return errors.New("publisher_missing")
	}
	resp, err := p.client.Get(p.metadataURL)
	if err != nil {
		return errors.New("feed_unavailable")
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		return errors.New("feed_unavailable")
	}
	var releases []githubRelease
	if json.NewDecoder(io.LimitReader(resp.Body, 8<<20)).Decode(&releases) != nil {
		return errors.New("feed_invalid")
	}
	if p.state.checked(time.Now().UTC()) != nil {
		return errors.New("journal_error")
	}

	dir := p.state.dir
	f := p.feed
	previous := f.cachedIn(dir)
	floor := f.Installed
	if previous != "" {
		floor = previous
	}
	name := "stevora-os-" + f.Board + ".raucb"
	tag, selected := newest(releases, floor, name)
	size := selected.Size
	if size == 0 {
		if previous != "" {
			p.state.transfer("ready", "", previous, 0, 0)
		} else {
			p.state.transfer("current", "", "", 0, 0)
		}
		return nil
	}
	if !p.space(dir, size) {
		return errors.New("insufficient_space")
	}
	p.state.transfer("downloading", "", tag, 0, size)
	asset, err := p.client.Get(p.downloadURL + "/" + tag + "/" + name)
	if err != nil {
		return errors.New("download_interrupted")
	}
	defer asset.Body.Close()
	if asset.StatusCode != 200 {
		return errors.New("asset_unavailable")
	}

	file, err := os.CreateTemp(dir, "release-*.part")
	if err != nil {
		return errors.New("cache_error")
	}
	defer os.Remove(file.Name())
	digest := sha256.New()
	progress := &downloadProgress{state: p.state, tag: tag, total: size}
	n, err := io.Copy(io.MultiWriter(file, digest, progress), io.LimitReader(asset.Body, size+1))
	syncErr := file.Sync()
	closeErr := file.Close()
	if err != nil || syncErr != nil || closeErr != nil || n != size {
		return errors.New("download_interrupted")
	}
	if fmt.Sprintf("sha256:%x", digest.Sum(nil)) != selected.Digest {
		return errors.New("invalid_checksum")
	}
	p.state.transfer("verifying", "", tag, n, size)
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	if err = p.verify(ctx, cert, file.Name()); err != nil {
		return err
	}
	if os.Rename(file.Name(), f.pathIn(dir, tag)) != nil {
		return errors.New("cache_error")
	}
	if previous != "" {
		os.Remove(f.pathIn(dir, previous))
	}
	p.state.transfer("ready", "", tag, n, size)
	return nil
}

type downloadProgress struct {
	state           *updateState
	tag             string
	total, received int64
}

func (p *downloadProgress) Write(data []byte) (int, error) {
	p.received += int64(len(data))
	p.state.transfer("downloading", "", p.tag, min(p.received, p.total), p.total)
	return len(data), nil
}

func (p *releasePoller) cleanCache(bootID string) {
	if p.feed == nil {
		return
	}
	f := p.feed
	dir := p.state.dir
	patterns := []string{"release-*.part"}
	pending := p.state.read().Pending
	if pending == nil || pending.BootID != bootID || pending.Phase != "installing" {
		patterns = append(patterns, "upload-*.raucb", "installing-release.raucb")
	}
	for _, pattern := range patterns {
		files, _ := filepath.Glob(filepath.Join(dir, pattern))
		for _, file := range files {
			os.Remove(file)
		}
	}
	bundles, _ := filepath.Glob(filepath.Join(dir, f.Board+"-"+f.tagPrefix()+"*.raucb"))
	for _, file := range bundles {
		tag := strings.TrimSuffix(strings.TrimPrefix(filepath.Base(file), f.Board+"-"), ".raucb")
		if releaseNumber(tag) <= releaseNumber(f.Installed) {
			os.Remove(file)
		}
	}
}
func (p *releasePoller) monitor() {
	p.start()
	ticker := time.NewTicker(30 * time.Minute)
	defer ticker.Stop()
	for range ticker.C {
		p.start()
	}
}
