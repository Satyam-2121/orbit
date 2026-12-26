package main

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

type transport func(*http.Request) (*http.Response, error)

func (fn transport) RoundTrip(req *http.Request) (*http.Response, error) { return fn(req) }
func simulate(a *app, path, body, origin string) *httptest.ResponseRecorder {
	method := "GET"
	if body != "" {
		method = "POST"
	}
	req := httptest.NewRequest(method, "http://"+address+path, strings.NewReader(body))
	req.Header.Set("X-Orbit", "local")
	req.Header.Set("Origin", origin)
	out := httptest.NewRecorder()
	a.routes().ServeHTTP(out, req)
	return out
}
func TestGateway(t *testing.T) {
	const events = "data: {\"choices\":[{\"delta\":{\"content\":\"hi\"}}]}\n\ndata: [DONE]\n\n"
	upstream := transport(func(req *http.Request) (*http.Response, error) {
		if req.Header.Get("Authorization") != "Bearer private-test" || req.URL.Host != "provider.invalid" {
			t.Fatal("wrong upstream")
		}
		var chat chatRequest
		if json.NewDecoder(req.Body).Decode(&chat) != nil || !chat.Stream || chat.Model != "configured-model" || len(chat.Messages) != 1 {
			t.Fatal("request routing or history failed")
		}
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(events))}, nil
	})
	a := app{client: &http.Client{Transport: upstream}, slots: make(chan struct{}, 1), models: []model{{"test", "Test model", "server", "configured-model", "https://provider.invalid/", "private-test"}}}
	home := simulate(&a, "/", "", "")
	if home.Code != 200 || !strings.Contains(home.Body.String(), "app.js") {
		t.Fatal("UI is missing")
	}
	list := simulate(&a, "/api/models", "", "")
	if list.Code != 200 || strings.Contains(list.Body.String(), "private-test") || strings.Contains(list.Body.String(), "provider.invalid") {
		t.Fatal("model list must exclude credentials and internal settings")
	}
	ask := `{"model":"test","messages":[{"role":"user","content":"hi"}]}`
	result := simulate(&a, "/api/chat", ask, "http://"+address)
	if !result.Flushed || result.Body.String() != events {
		t.Fatalf("expected a flushed stream, received %s", result.Body.String())
	}
	if simulate(&a, "/api/chat", ask, "https://example.invalid").Code != 403 {
		t.Fatal("foreign origin allowed")
	}
	if simulate(&a, "/api/chat", strings.Replace(ask, "test", "invalid", 1), "").Code != 400 {
		t.Fatal("unconfigured model allowed")
	}
	if simulate(&a, "/api/chat", `{}`, "").Code != 400 {
		t.Fatal("missing history accepted")
	}
	a.slots <- struct{}{}
	if simulate(&a, "/api/chat", ask, "").Code != 429 {
		t.Fatal("capacity guard failed")
	}
}
func TestLocalBoundary(t *testing.T) {
	a := app{}
	for _, host := range []string{address, "fake.invalid"} {
		req := httptest.NewRequest("GET", "http://"+host+"/api/models", nil)
		w := httptest.NewRecorder()
		if host != address {
			req.Header.Set("X-Orbit", "local")
		}
		a.routes().ServeHTTP(w, req)
		if w.Code != 403 {
			t.Fatal("missing local header or invalid host allowed")
		}
	}
}
