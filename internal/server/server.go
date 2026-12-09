package server

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io/fs"
	"log"
	"net"
	"net/http"
	"net/http/httputil"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"nestbox/internal/catalog"
	"nestbox/internal/config"
	"nestbox/internal/kiwix"
)

type Server struct {
	cfg   config.Config
	ui    fs.FS
	books []catalog.Book
	maps  []catalog.Map
	media []catalog.MediaGroup
	kiwix *kiwix.Process
	http  *http.Server
	mu    sync.RWMutex
	stop  func()
}

func New(cfg config.Config, ui fs.FS, books []catalog.Book, maps []catalog.Map, media []catalog.MediaGroup, kx *kiwix.Process, stop func()) *Server {
	if media == nil {
		media = []catalog.MediaGroup{}
	}
	return &Server{cfg: cfg, ui: ui, books: books, maps: maps, media: media, kiwix: kx, stop: stop}
}

func (s *Server) SetKiwix(kx *kiwix.Process) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.kiwix = kx
}

func (s *Server) SetBooks(books []catalog.Book) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.books = books
}

func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/health", s.handleHealth)
	mux.HandleFunc("GET /api/library", s.handleLibrary)
	mux.HandleFunc("GET /api/search", s.handleSearch)
	mux.HandleFunc("POST /api/shutdown", s.handleShutdown)
	mux.HandleFunc("GET /maps/{file}", s.handleMapFile)
	mux.HandleFunc("GET /media/{file...}", s.handleMediaFile)

	if s.kiwix != nil {
		target, _ := url.Parse(fmt.Sprintf("http://127.0.0.1:%d", s.kiwix.Port))
		proxy := httputil.NewSingleHostReverseProxy(target)
		proxy.FlushInterval = 50 * time.Millisecond
		proxy.ModifyResponse = s.rewriteLocation
		proxy.ErrorHandler = func(w http.ResponseWriter, r *http.Request, err error) {
			log.Printf("kiwix proxy: %v", err)
			http.Error(w, "Wikipedia reader is unavailable.", http.StatusBadGateway)
		}
		mux.Handle("/wiki", proxy)
		mux.Handle("/wiki/", proxy)
	}

	mux.HandleFunc("/", s.handleUI)
	return mux
}

func (s *Server) ListenAndServe() error {
	ln, err := net.Listen("tcp", s.cfg.Addr())
	if err != nil {
		return fmt.Errorf("listen %s: %w", s.cfg.Addr(), err)
	}
	s.http = &http.Server{
		Handler:           s.Handler(),
		ReadHeaderTimeout: 10 * time.Second,
	}
	log.Printf("Nestbox listening on %s", s.cfg.PublicURL())
	return s.http.Serve(ln)
}

func (s *Server) Shutdown(ctx context.Context) error {
	if s.http == nil {
		return nil
	}
	return s.http.Shutdown(ctx)
}

func (s *Server) handleHealth(w http.ResponseWriter, r *http.Request) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":      true,
		"name":    "Nestbox",
		"bind":    s.cfg.Addr(),
		"url":     s.cfg.PublicURL(),
		"kiwix":   s.kiwix != nil && s.kiwix.Alive(),
		"books":   len(s.books),
		"maps":    len(s.maps),
		"media":   len(s.media),
		"offline": true,
	})
}

func (s *Server) handleLibrary(w http.ResponseWriter, r *http.Request) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	writeJSON(w, http.StatusOK, map[string]any{
		"books": s.books,
		"maps":  s.maps,
		"media": s.media,
	})
}

func (s *Server) handleMapFile(w http.ResponseWriter, r *http.Request) {
	name := path.Base(r.PathValue("file"))
	if name == "." || name == "/" || !strings.HasSuffix(strings.ToLower(name), ".pmtiles") {
		http.NotFound(w, r)
		return
	}
	full := filepath.Join(s.cfg.ContentDir, "maps", name)
	if rel, err := filepath.Rel(filepath.Join(s.cfg.ContentDir, "maps"), full); err != nil || strings.HasPrefix(rel, "..") {
		http.NotFound(w, r)
		return
	}
	f, err := os.Open(full)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", "application/vnd.pmtiles")
	http.ServeContent(w, r, name, info.ModTime(), f)
}

var mediaTypes = map[string]string{
	".mp3":  "audio/mpeg",
	".flac": "audio/flac",
	".m4a":  "audio/mp4",
	".mp4":  "video/mp4",
	".m4v":  "video/mp4",
	".webm": "video/webm",
	".ogv":  "video/ogg",
	".pdf":  "application/pdf",
}

func (s *Server) handleMediaFile(w http.ResponseWriter, r *http.Request) {
	rel := path.Clean("/" + r.PathValue("file"))
	rel = strings.TrimPrefix(rel, "/")
	if rel == "" || rel == "." || strings.HasPrefix(rel, "../") || strings.Contains(rel, "/../") {
		http.NotFound(w, r)
		return
	}
	mimeType, ok := mediaTypes[strings.ToLower(path.Ext(rel))]
	if !ok {
		http.NotFound(w, r)
		return
	}
	root := filepath.Join(s.cfg.ContentDir, "media")
	full := filepath.Join(root, filepath.FromSlash(rel))
	rootResolved, err := filepath.EvalSymlinks(root)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	resolved, err := filepath.EvalSymlinks(full)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	back, err := filepath.Rel(rootResolved, resolved)
	if err != nil || back == ".." || strings.HasPrefix(back, ".."+string(filepath.Separator)) {
		http.NotFound(w, r)
		return
	}
	f, err := os.Open(resolved)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil || info.IsDir() {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", mimeType)
	http.ServeContent(w, r, path.Base(rel), info.ModTime(), f)
}

type hit struct {
	Title      string `json:"title"`
	BookID     string `json:"bookId"`
	BookTitle  string `json:"bookTitle"`
	Path       string `json:"path"`
	Kind       string `json:"kind"`
	ViewerURL  string `json:"viewerURL"`
	ContentURL string `json:"contentURL"`
}

func (s *Server) handleSearch(w http.ResponseWriter, r *http.Request) {
	q := strings.TrimSpace(r.URL.Query().Get("q"))
	bookID := strings.TrimSpace(r.URL.Query().Get("book"))
	if q == "" {
		writeJSON(w, http.StatusOK, map[string]any{"hits": []any{}})
		return
	}

	s.mu.RLock()
	kx := s.kiwix
	books := s.books
	media := s.media
	s.mu.RUnlock()

	var hits []hit
	if bookID == "" {
		hits = append(hits, mediaHits(media, q)...)
	}
	if kx == nil {
		if len(hits) == 0 {
			http.Error(w, "reader is not running", http.StatusServiceUnavailable)
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"hits": hits})
		return
	}

	var targets []catalog.Book
	if bookID != "" {
		for _, b := range books {
			if b.ID == bookID {
				targets = append(targets, b)
				break
			}
		}
	} else {
		targets = books
	}

	seen := map[string]bool{}
	zimHits := 0
	for _, b := range targets {
		suggestions, err := kx.Suggest(b.ID, q, 20)
		if err != nil {
			log.Printf("suggest %s: %v", b.ID, err)
		}
		for _, sh := range suggestions {
			if sh.Kind == "ftsearch" || sh.Kind == "pattern" || strings.Contains(strings.ToLower(sh.Kind), "search") {
				continue
			}
			key := b.ID + "\x00" + sh.Path + "\x00" + sh.Title
			if seen[key] {
				continue
			}
			seen[key] = true
			pathInZim := strings.TrimPrefix(sh.Path, "/")
			viewer := "/wiki/viewer#" + b.ID
			if pathInZim != "" {
				viewer += "/" + pathInZim
			}
			content := "/wiki/content/" + b.ID
			if pathInZim != "" {
				content += "/" + pathInZim
			}
			hits = append(hits, hit{
				Title:      sh.Title,
				BookID:     b.ID,
				BookTitle:  b.Title,
				Path:       pathInZim,
				Kind:       "title",
				ViewerURL:  viewer,
				ContentURL: content,
			})
			zimHits++
		}
		if zimHits < 5 {
			extra, err := kx.SearchXML(b.ID, q)
			if err != nil {
				log.Printf("search %s: %v", b.ID, err)
				continue
			}
			for _, sh := range extra {
				key := b.ID + "\x00" + sh.Path + "\x00" + sh.Title
				if seen[key] {
					continue
				}
				seen[key] = true
				pathInZim := strings.TrimPrefix(sh.Path, "/")
				viewer := "/wiki/viewer#" + b.ID
				if pathInZim != "" {
					viewer += "/" + pathInZim
				}
				hits = append(hits, hit{
					Title:      sh.Title,
					BookID:     b.ID,
					BookTitle:  b.Title,
					Path:       pathInZim,
					Kind:       "search",
					ViewerURL:  viewer,
					ContentURL: "/wiki/content/" + b.ID + "/" + pathInZim,
				})
				zimHits++
			}
		}
	}
	if hits == nil {
		hits = []hit{}
	}
	writeJSON(w, http.StatusOK, map[string]any{"hits": hits})
}

func mediaHits(groups []catalog.MediaGroup, q string) []hit {
	needle := strings.ToLower(q)
	var hits []hit
	for _, group := range groups {
		for _, item := range group.Items {
			hay := strings.ToLower(item.Title + " " + item.Creator + " " + item.Collection + " " + group.Title)
			if !strings.Contains(hay, needle) {
				continue
			}
			hits = append(hits, hit{
				Title:      item.Title,
				BookID:     group.ID,
				BookTitle:  group.Title,
				Path:       item.Path,
				Kind:       "media",
				ViewerURL:  item.MediaURL,
				ContentURL: item.MediaURL,
			})
			if len(hits) >= 30 {
				return hits
			}
		}
	}
	return hits
}

func (s *Server) handleShutdown(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "message": "Nestbox is shutting down."})
	go func() {
		time.Sleep(200 * time.Millisecond)
		if s.stop != nil {
			s.stop()
		}
	}()
}

func (s *Server) handleUI(w http.ResponseWriter, r *http.Request) {
	p := strings.TrimPrefix(r.URL.Path, "/")
	if p == "" {
		p = "index.html"
	}
	data, err := fs.ReadFile(s.ui, p)
	if err != nil {
		if path.Ext(p) == "" || strings.HasSuffix(p, "/") {
			data, err = fs.ReadFile(s.ui, "index.html")
		}
		if err != nil {
			http.NotFound(w, r)
			return
		}
		p = "index.html"
	}
	w.Header().Set("Cache-Control", "no-store")
	http.ServeContent(w, r, p, time.Time{}, bytes.NewReader(data))
}

func (s *Server) rewriteLocation(resp *http.Response) error {
	loc := resp.Header.Get("Location")
	if loc == "" || s.kiwix == nil {
		return nil
	}
	u, err := url.Parse(loc)
	if err != nil {
		return nil
	}
	if u.Host == "" {
		return nil
	}
	kiwixHost := fmt.Sprintf("127.0.0.1:%d", s.kiwix.Port)
	if u.Host != kiwixHost && u.Host != "127.0.0.1" {
		return nil
	}
	req := resp.Request
	if req == nil {
		return nil
	}
	u.Scheme = "http"
	u.Host = req.Host
	resp.Header.Set("Location", u.String())
	return nil
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	enc := json.NewEncoder(w)
	enc.SetEscapeHTML(true)
	_ = enc.Encode(v)
}

func LogToStdout() {
	log.SetOutput(os.Stdout)
	log.SetFlags(log.LstdFlags)
	log.SetPrefix("nestbox: ")
}
