package main

import (
	"bufio"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"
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

func TestGatewayFlushesBeforeUpstreamCompletesAndReleasesSlotOnCancel(t *testing.T) {
	const fragment = "data: {\"choices\":[{\"delta\":{\"content\":\"first\"}}]}\n\n"
	const done = "data: [DONE]\n\n"
	upstreamCanceled := make(chan struct{})
	var calls atomic.Int32
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/event-stream")
		if calls.Add(1) == 1 {
			io.WriteString(w, fragment)
			w.(http.Flusher).Flush()
			// Deliberately never finish until the downstream client disconnects.
			<-r.Context().Done()
			close(upstreamCanceled)
			return
		}
		io.WriteString(w, fragment+done)
	}))
	defer upstream.Close()
	a := app{client: upstream.Client(), slots: make(chan struct{}, 1), models: []model{{"test", "Test", "server", "configured-model", upstream.URL, ""}}}
	firstHandlerDone := make(chan struct{})
	var requests atomic.Int32
	routes := a.routes()
	gateway := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if requests.Add(1) == 1 {
			defer close(firstHandlerDone)
		}
		routes.ServeHTTP(w, r)
	}))
	defer gateway.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	request := func(ctx context.Context) (*http.Response, error) {
		req, err := http.NewRequestWithContext(ctx, http.MethodPost, gateway.URL+"/api/chat",
			strings.NewReader(`{"model":"test","messages":[{"role":"user","content":"hi"}]}`))
		if err != nil {
			return nil, err
		}
		req.Host = address
		req.Header.Set("X-Orbit", "local")
		return gateway.Client().Do(req)
	}
	firstCtx, stopFirst := context.WithCancel(ctx)
	defer stopFirst()
	res, err := request(firstCtx)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		t.Fatalf("first status %d", res.StatusCode)
	}
	reader := bufio.NewReader(res.Body)
	line, err := reader.ReadString('\n')
	if err != nil {
		t.Fatal(err)
	}
	blank, err := reader.ReadString('\n')
	if err != nil || line+blank != fragment {
		t.Fatalf("first event %q %q, %v", line, blank, err)
	}
	// The upstream is still waiting: this request must see the single-slot limit.
	busy, err := request(ctx)
	if err != nil {
		t.Fatal(err)
	}
	busy.Body.Close()
	if busy.StatusCode != http.StatusTooManyRequests {
		t.Fatalf("busy status %d", busy.StatusCode)
	}
	stopFirst()
	for _, signal := range []<-chan struct{}{upstreamCanceled, firstHandlerDone} {
		select {
		case <-signal:
		case <-ctx.Done():
			t.Fatal("cancel did not reach upstream or release the handler")
		}
	}
	next, err := request(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer next.Body.Close()
	body, err := io.ReadAll(next.Body)
	if err != nil || next.StatusCode != 200 || string(body) != fragment+done {
		t.Fatalf("subsequent response: status %d, body %q, error %v", next.StatusCode, body, err)
	}
	if calls.Load() != 2 {
		t.Fatalf("unexpected upstream calls: %d", calls.Load())
	}
}

func TestGatewayRejectsOversizedOrInvalidHistoryBeforeUpstream(t *testing.T) {
	var forwarded int
	upstream := transport(func(req *http.Request) (*http.Response, error) {
		forwarded++
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader("data: [DONE]\n\n"))}, nil
	})
	a := app{client: &http.Client{Transport: upstream}, slots: make(chan struct{}, 1), models: []model{{"test", "Test", "server", "configured-model", "https://provider.invalid/", ""}}}
	const valid = `{"model":"test","messages":[{"role":"user","content":"hi"}]}`
	const maxBody = 2 << 20
	exact := valid + strings.Repeat(" ", maxBody-len(valid))
	if got := simulate(&a, "/api/chat", exact, "").Code; got != 200 || forwarded != 1 {
		t.Fatalf("exact limit: status %d, forwarded %d", got, forwarded)
	}
	tooMany := `{"model":"test","messages":[` + strings.TrimSuffix(strings.Repeat(`{"role":"user","content":"hi"},`, 31), ",") + "]}"
	for _, tc := range []struct{ name, body string }{
		{"one byte over", exact + " "},
		{"trailing value", valid + "{}"},
		{"unknown role", strings.Replace(valid, "user", "tool", 1)},
		{"too many messages", tooMany},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if got := simulate(&a, "/api/chat", tc.body, "").Code; got != http.StatusBadRequest || forwarded != 1 {
				t.Fatalf("status %d, forwarded %d", got, forwarded)
			}
		})
	}
}
