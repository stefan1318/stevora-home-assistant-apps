package main

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

var (
	errSignature   = errors.New("invalid_signature")
	errWrongTarget = errors.New("wrong_target")
	errRAUCStatus  = errors.New("rauc_status_unavailable")
)

type bootEvent struct {
	Release string    `json:"release"`
	Result  string    `json:"result"`
	At      time.Time `json:"at"`
}

type pendingInstall struct {
	Release string
	Source  string
	BootID  string
	Phase   string
}

type updateJournal struct {
	LastCheck *time.Time      `json:"last_check,omitempty"`
	History   []bootEvent     `json:"history"`
	Pending   *pendingInstall `json:"pending,omitempty"`
}

type updateSnapshot struct {
	updateJournal
	Phase      string `json:"phase"`
	Diagnostic string `json:"diagnostic,omitempty"`
	Candidate  string `json:"candidate,omitempty"`
	Downloaded int64  `json:"downloaded_bytes"`
	Total      int64  `json:"total_bytes"`
}

type updateState struct {
	mu       sync.Mutex
	dir      string
	snapshot updateSnapshot
}

func loadUpdateState(dir string) *updateState {
	state := &updateState{dir: dir}
	state.snapshot.Phase = "idle"
	if data, err := os.ReadFile(filepath.Join(dir, "journal.json")); err == nil {
		if json.Unmarshal(data, &state.snapshot.updateJournal) != nil {
			state.snapshot.updateJournal = updateJournal{}
			state.snapshot.Diagnostic = "journal_error"
		}
	}
	return state
}

func (s *updateState) persist(journal updateJournal) error {
	if err := os.MkdirAll(s.dir, 0700); err != nil {
		return err
	}
	data, err := json.Marshal(journal)
	if err != nil {
		return err
	}
	if err = writeAtomic(filepath.Join(s.dir, "journal.json"), data, 0600); err != nil {
		return err
	}
	dir, err := os.Open(s.dir)
	if err != nil {
		return err
	}
	defer dir.Close()
	return dir.Sync()
}

func (s *updateState) read() updateSnapshot {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.snapshot
}

func (s *updateState) transfer(phase, code, candidate string, downloaded, total int64) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.snapshot.Phase, s.snapshot.Diagnostic, s.snapshot.Candidate = phase, code, candidate
	s.snapshot.Downloaded, s.snapshot.Total = downloaded, total
}

func (s *updateState) checked(now time.Time) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	journal := s.snapshot.updateJournal
	journal.LastCheck = &now
	if err := s.persist(journal); err != nil {
		return err
	}
	s.snapshot.updateJournal = journal
	return nil
}

func (s *updateState) mark(pending *pendingInstall) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	journal := s.snapshot.updateJournal
	journal.Pending = pending
	if err := s.persist(journal); err != nil {
		return err
	}
	s.snapshot.updateJournal = journal
	return nil
}

func (s *updateState) observeBoot(release, bootID string, now time.Time) error {
	if releaseNumber(release) <= 0 || bootID == "" {
		return nil
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	journal := s.snapshot.updateJournal
	var last string
	if count := len(journal.History); count > 0 {
		last = journal.History[count-1].Release
	}
	result := "booted"
	if pending := journal.Pending; pending != nil && pending.BootID != bootID {
		switch {
		case release == pending.Release:
			result = "activated"
		case release == pending.Source:
			result = "previous_version_booted"
		}
		journal.Pending = nil
	} else if last == release {
		return nil
	} else if releaseNumber(last) > releaseNumber(release) {
		result = "previous_version_booted"
	}
	journal.History = append(append([]bootEvent(nil), journal.History...), bootEvent{release, result, now})
	if len(journal.History) > 30 {
		journal.History = journal.History[len(journal.History)-30:]
	}
	if err := s.persist(journal); err != nil {
		return err
	}
	s.snapshot.updateJournal = journal
	return nil
}

// Read only RAUC's known variables. Never evaluate the output as shell code.
func raucField(output []byte, field string) string {
	for _, line := range strings.Split(string(output), "\n") {
		if value, ok := strings.CutPrefix(line, field+"="); ok {
			return strings.Trim(value, "'\"")
		}
	}
	return ""
}

func verifyTarget(ctx context.Context, cert, bundle string, run func(context.Context, ...string) ([]byte, error)) error {
	info, err := run(ctx, "--keyring", cert, "info", "--output-format=shell", bundle)
	if err != nil {
		return errSignature
	}
	status, err := run(ctx, "status", "--output-format=shell")
	if err != nil {
		return errRAUCStatus
	}
	compatible := raucField(status, "RAUC_SYSTEM_COMPATIBLE")
	manifest := raucField(info, "RAUC_MF_COMPATIBLE")
	if compatible == "" || manifest == "" {
		return errRAUCStatus
	}
	if compatible != manifest {
		return errWrongTarget
	}
	return nil
}

func runRAUC(ctx context.Context, args ...string) ([]byte, error) {
	return exec.CommandContext(ctx, "rauc", args...).Output()
}
