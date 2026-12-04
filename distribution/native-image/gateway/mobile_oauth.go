package main

import (
	"net/url"
	"regexp"
)

const stevoraIOSClient = "https://raw.githubusercontent.com/stefan1318/HA_iOS/e1081cb7f86006eb1d11b8bca336c7247e245b0b/STEVORA/oauth/ios-client.html"

var s256Challenge = regexp.MustCompile(`^[a-zA-Z0-9_-]{43}$`)

// Recognize the shipped mobile callback pairs. Core still validates the client,
 // callback and PKCE when issuing the authorization code.
func isNativeMobileOAuth(query url.Values) bool {
	for _, key := range []string{"client_id", "redirect_uri", "response_type", "state", "code_challenge", "code_challenge_method"} {
		if len(query[key]) > 1 {
			return false
		}
	}
	if query.Get("response_type") != "code" {
		return false
	}
	pkce := query.Has("code_challenge") || query.Has("code_challenge_method")
	if pkce && (query.Get("code_challenge_method") != "S256" || !s256Challenge.MatchString(query.Get("code_challenge"))) {
		return false
	}
	switch query.Get("client_id") {
	case "https://home-assistant.io/android":
		return query.Get("redirect_uri") == "homeassistant://auth-callback"
	case stevoraIOSClient:
		return pkce && query.Get("redirect_uri") == "com.stevora://auth/callback"
	}
	return false
}
