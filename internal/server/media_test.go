package server

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"

	"nestbox/internal/catalog"
	"nestbox/internal/config"
)

func TestMediaServingAndSearch(t *testing.T) {
	dir := t.TempDir()
	movieDir := filepath.Join(dir, "media", "movies", "nosferatu")
	if err := os.MkdirAll(movieDir, 0o755); err != nil {
		t.Fatal(err)
	}
	body := "0123456789abcdef"
	if err := os.WriteFile(filepath.Join(movieDir, "Nosferatu.mp4"), []byte(body), 0o644); err != nil {
		t.Fatal(err)
	}
	catalogJSON := `{
	  "items": [{
	    "id": "nosferatu",
	    "title": "Nosferatu",
	    "creator": "F. W. Murnau",
	    "year": "1922",
	    "kind": "movie",
	    "filename": "movies/nosferatu/Nosferatu.mp4",
	    "rights": "Public domain"
	  }]
	}`
	if err := os.WriteFile(filepath.Join(dir, "media", "catalog.json"), []byte(catalogJSON), 0o644); err != nil {
		t.Fatal(err)
	}
	groups, err := catalog.ScanMedia(dir)
	if err != nil {
		t.Fatal(err)
	}
	srv := New(config.Config{ContentDir: dir}, fstest.MapFS{}, nil, nil, groups, nil, nil)
	handler := srv.Handler()

	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodGet, "/media/movies/nosferatu/Nosferatu.mp4", nil)
	handler.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("status %d", rec.Code)
	}
	if rec.Header().Get("Content-Type") != "video/mp4" {
		t.Fatalf("content type %q", rec.Header().Get("Content-Type"))
	}
	if rec.Body.String() != body {
		t.Fatalf("body %q", rec.Body.String())
	}

	rec = httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodGet, "/media/movies/nosferatu/Nosferatu.mp4", nil)
	req.Header.Set("Range", "bytes=0-3")
	handler.ServeHTTP(rec, req)
	if rec.Code != http.StatusPartialContent {
		t.Fatalf("range status %d", rec.Code)
	}
	got, _ := io.ReadAll(rec.Body)
	if string(got) != "0123" {
		t.Fatalf("range body %q", got)
	}

	secret := filepath.Join(dir, "secret.txt")
	if err := os.WriteFile(secret, []byte("top-secret"), 0o644); err != nil {
		t.Fatal(err)
	}
	for _, target := range []string{
		"/media/movies/nosferatu/../../secret.txt",
		"/media/../secret.txt",
		"/media/%2e%2e/secret.txt",
		"/media/movies/nosferatu/%2e%2e/%2e%2e/secret.txt",
	} {
		rec = httptest.NewRecorder()
		req = httptest.NewRequest(http.MethodGet, target, nil)
		handler.ServeHTTP(rec, req)
		if rec.Code == http.StatusOK || rec.Code == http.StatusPartialContent || strings.Contains(rec.Body.String(), "top-secret") {
			t.Fatalf("traversal %s status %d body %q", target, rec.Code, rec.Body.String())
		}
	}

	rec = httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodGet, "/media/catalog.json", nil)
	handler.ServeHTTP(rec, req)
	if rec.Code != http.StatusNotFound {
		t.Fatalf("catalog status %d", rec.Code)
	}

	rec = httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodGet, "/api/search?q=nosferatu", nil)
	handler.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("search status %d body %s", rec.Code, rec.Body.String())
	}
	var payload struct {
		Hits []struct {
			Title  string `json:"title"`
			Kind   string `json:"kind"`
			BookID string `json:"bookId"`
			Path   string `json:"path"`
		} `json:"hits"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &payload); err != nil {
		t.Fatal(err)
	}
	if len(payload.Hits) != 1 || payload.Hits[0].Kind != "media" || payload.Hits[0].Title != "Nosferatu" {
		t.Fatalf("hits %+v", payload.Hits)
	}
	if !strings.Contains(payload.Hits[0].Path, "Nosferatu.mp4") {
		t.Fatalf("path %q", payload.Hits[0].Path)
	}
}
