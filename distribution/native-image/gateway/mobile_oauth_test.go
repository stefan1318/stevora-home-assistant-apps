package main

import (
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestMobileOAuthRoute(t *testing.T) {
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte("stock recovery"))
	}))
	defer upstream.Close()
	core, _ := url.Parse(upstream.URL)
	root := t.TempDir()
	if err := os.WriteFile(filepath.Join(root, "index.html"), []byte("native mobile login"), 0600); err != nil {
		t.Fatal(err)
	}
	router := newRouter(root, core)
	cases := []struct {
		name, client, callback, challenge, method string
		native bool
	}{
		{"android", "https://home-assistant.io/android", "homeassistant://auth-callback", "", "", true},
		{"ios", stevoraIOSClient, "com.stevora://auth/callback", strings.Repeat("a", 43), "S256", true},
		{"missing PKCE", stevoraIOSClient, "com.stevora://auth/callback", "", "", false},
		{"invalid callback", stevoraIOSClient, "https://example.invalid", strings.Repeat("b", 43), "S256", false},
		{"other client", "https://example.invalid/", "homeassistant://auth-callback", "", "", false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			query := url.Values{"client_id": {tc.client}, "redirect_uri": {tc.callback}, "response_type": {"code"}}
			if tc.challenge != "" {
				query.Set("code_challenge", tc.challenge)
				query.Set("code_challenge_method", tc.method)
			}
			response := httptest.NewRecorder()
			router.ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/auth/authorize?"+query.Encode(), nil))
			if got := strings.Contains(response.Body.String(), "native mobile login"); response.Code != http.StatusOK || got != tc.native {
				t.Fatalf("mobile route = %t, status %d, want native %t", got, response.Code, tc.native)
			}
		})
	}
}
