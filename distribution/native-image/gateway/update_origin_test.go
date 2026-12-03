package main

import (
	"net/http/httptest"
	"testing"
)

func TestRequestOriginTrustsOnlyConfiguredReverseProxies(t *testing.T) {
	t.Setenv("STEVORA_TRUSTED_PROXIES", "127.0.0.1, 10.42.0.0/16")

	cases := []struct {
		name, remote, proto, forwardedHost, want string
		tls bool
	}{
		{"untrusted_header_ignored", "203.0.113.20:1234", "https", "", "http://home.example:8443", false},
		{"trusted_cidr_https", "10.42.12.8:1234", "https", "", "https://home.example:8443", false},
		{"trusted_exact_ip_https", "127.0.0.1:1234", "https", "", "https://home.example:8443", false},
		{"trusted_proxy_keeps_public_host", "127.0.0.1:1234", "https", "evil.example", "https://home.example:8443", false},
		{"invalid_forwarded_proto_ignored", "127.0.0.1:1234", "https,http", "", "http://home.example:8443", false},
		{"forwarded_host_without_proto_ignored", "127.0.0.1:1234", "", "evil.example", "http://home.example:8443", false},
		{"direct_tls_is_authoritative", "203.0.113.20:1234", "http", "", "https://home.example:8443", true},
		{"out_of_cidr", "10.43.1.1:1234", "https", "", "http://home.example:8443", false},
		{"malformed_remote", "not-an-address", "https", "", "http://home.example:8443", false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			endpoint := "http://home.example:8443/stevora-update"
			if tc.tls {
				endpoint = "https://home.example:8443/stevora-update"
			}
			r := httptest.NewRequest("POST", endpoint, nil)
			r.RemoteAddr = tc.remote
			if tc.proto != "" {
				r.Header.Set("X-Forwarded-Proto", tc.proto)
			}
			if tc.forwardedHost != "" {
				r.Header.Set("X-Forwarded-Host", tc.forwardedHost)
			}
			if got := requestOrigin(r); got != tc.want {
				t.Fatalf("origin mismatch: got %q; want %q", got, tc.want)
			}
		})
	}
}

func TestRequestOriginForwardsNothingByDefault(t *testing.T) {
	t.Setenv("STEVORA_TRUSTED_PROXIES", "")
	r := httptest.NewRequest("POST", "http://home.example/stevora-update", nil)
	r.RemoteAddr = "127.0.0.1:9000"
	r.Header.Set("X-Forwarded-Proto", "https")
	if got := requestOrigin(r); got != "http://home.example" {
		t.Fatalf("unconfigured proxy must not be trusted, got %q", got)
	}
}
