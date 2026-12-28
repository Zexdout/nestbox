package catalog

import (
	"encoding/json"
	"fmt"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"sort"
	"strings"
	"unicode"
)

// MediaItem is one audio, video, sheet-music, or literature PDF file on disk.
type MediaItem struct {
	ID         string `json:"id"`
	Title      string `json:"title"`
	Creator    string `json:"creator,omitempty"`
	Year       string `json:"year,omitempty"`
	Collection string `json:"collection,omitempty"`
	Kind       string `json:"kind"`
	Filename   string `json:"filename"`
	Path       string `json:"path"`
	SizeBytes  int64  `json:"sizeBytes"`
	MediaURL   string `json:"mediaURL"`
	Source     string `json:"source,omitempty"`
	Rights     string `json:"rights,omitempty"`
}

// MediaGroup is a shelf card: one film, one album, one series, or one composer.
type MediaGroup struct {
	ID          string      `json:"id"`
	Title       string      `json:"title"`
	Kind        string      `json:"kind"`
	Description string      `json:"description"`
	SizeBytes   int64       `json:"sizeBytes"`
	Items       []MediaItem `json:"items"`
}

type catalogDocument struct {
	Items []catalogEntry `json:"items"`
}

type catalogEntry struct {
	ID         string `json:"id"`
	Title      string `json:"title"`
	Creator    string `json:"creator"`
	Year       string `json:"year"`
	Collection string `json:"collection"`
	Kind       string `json:"kind"`
	Filename   string `json:"filename"`
	Source     string `json:"source"`
	Rights     string `json:"rights"`
}

var mediaExtKind = map[string]string{
	".mp3":  "music",
	".flac": "music",
	".m4a":  "music",
	".mp4":  "movie",
	".m4v":  "movie",
	".webm": "movie",
	".ogv":  "movie",
	".pdf":  "sheet-music",
}

// ScanMedia reads content/media. catalog.json supplies titles. Files dropped
// in by hand still appear, titled from the filename. Literature ZIMs are
// ignored here; Scan picks those up as books. Literature PDFs are listed
// as public-domain books.
func ScanMedia(contentDir string) ([]MediaGroup, error) {
	root := filepath.Join(contentDir, "media")
	entries, err := readMediaCatalog(filepath.Join(root, "catalog.json"))
	if err != nil {
		return nil, err
	}

	seen := map[string]bool{}
	var items []MediaItem
	for _, ent := range entries {
		rel := cleanMediaRel(ent.Filename)
		if rel == "" || !allowedMediaExt(rel) || !knownMediaKind(ent.Kind) {
			continue
		}
		info, err := os.Stat(filepath.Join(root, filepath.FromSlash(rel)))
		if err != nil || info.IsDir() {
			continue
		}
		items = append(items, itemFromCatalog(ent, rel, info.Size()))
		seen[rel] = true
	}

	err = filepath.Walk(root, func(full string, info os.FileInfo, err error) error {
		if err != nil {
			if os.IsNotExist(err) {
				return nil
			}
			return err
		}
		if hiddenName(info.Name()) {
			if info.IsDir() {
				return filepath.SkipDir
			}
			return nil
		}
		if info.IsDir() {
			return nil
		}
		rel, err := filepath.Rel(root, full)
		if err != nil {
			return nil
		}
		rel = filepath.ToSlash(rel)
		if rel == "catalog.json" || strings.HasSuffix(rel, ".partial") || seen[rel] || !allowedMediaExt(rel) {
			return nil
		}
		if strings.HasPrefix(rel, "../") || strings.Contains(rel, "/../") {
			return nil
		}
		items = append(items, itemFromFile(rel, info.Size()))
		return nil
	})
	if err != nil && !os.IsNotExist(err) {
		return nil, err
	}
	if items == nil {
		return []MediaGroup{}, nil
	}
	return groupMedia(items), nil
}

func readMediaCatalog(path string) ([]catalogEntry, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		if os.IsNotExist(err) {
			return nil, nil
		}
		return nil, err
	}
	var doc catalogDocument
	if err := json.Unmarshal(data, &doc); err != nil {
		return nil, fmt.Errorf("parse %s: %w", path, err)
	}
	return doc.Items, nil
}

func itemFromCatalog(ent catalogEntry, rel string, size int64) MediaItem {
	title := strings.TrimSpace(ent.Title)
	if title == "" {
		title = titleFromMediaName(rel)
	}
	id := strings.TrimSpace(ent.ID)
	if id == "" {
		id = slug(rel)
	}
	return MediaItem{
		ID:         id,
		Title:      title,
		Creator:    strings.TrimSpace(ent.Creator),
		Year:       strings.TrimSpace(ent.Year),
		Collection: strings.TrimSpace(ent.Collection),
		Kind:       ent.Kind,
		Filename:   path.Base(rel),
		Path:       rel,
		SizeBytes:  size,
		MediaURL:   mediaURL(rel),
		Source:     strings.TrimSpace(ent.Source),
		Rights:     strings.TrimSpace(ent.Rights),
	}
}

func itemFromFile(rel string, size int64) MediaItem {
	kind := kindFromRel(rel)
	creator := ""
	collection := ""
	switch kind {
	case "music":
		collection = folderLabel(rel, "music", "Music")
	case "television":
		collection = folderLabel(rel, "television", "Television")
	case "sheet-music":
		creator = folderLabel(rel, "sheet-music", "")
	case "literature":
		collection = "Public-domain books"
	}
	return MediaItem{
		ID:         slug(rel),
		Title:      titleFromMediaName(rel),
		Creator:    creator,
		Collection: collection,
		Kind:       kind,
		Filename:   path.Base(rel),
		Path:       rel,
		SizeBytes:  size,
		MediaURL:   mediaURL(rel),
		Rights:     "Public domain",
	}
}

func groupMedia(items []MediaItem) []MediaGroup {
	order := []string{}
	buckets := map[string]*MediaGroup{}
	for _, item := range items {
		key, title := groupKey(item)
		g, ok := buckets[key]
		if !ok {
			g = &MediaGroup{
				ID:    slug(item.Kind + "-" + title),
				Title: title,
				Kind:  item.Kind,
			}
			buckets[key] = g
			order = append(order, key)
		}
		g.Items = append(g.Items, item)
		g.SizeBytes += item.SizeBytes
	}

	groups := make([]MediaGroup, 0, len(order))
	for _, key := range order {
		g := buckets[key]
		sort.Slice(g.Items, func(i, j int) bool {
			if g.Kind == "sheet-music" || g.Kind == "movie" || g.Kind == "literature" {
				return g.Items[i].Title < g.Items[j].Title
			}
			if g.Items[i].Path != g.Items[j].Path {
				return g.Items[i].Path < g.Items[j].Path
			}
			return g.Items[i].Title < g.Items[j].Title
		})
		g.Description = groupDescription(*g)
		groups = append(groups, *g)
	}
	sort.Slice(groups, func(i, j int) bool {
		if groups[i].Kind != groups[j].Kind {
			return kindOrder(groups[i].Kind) < kindOrder(groups[j].Kind)
		}
		return groups[i].Title < groups[j].Title
	})
	return groups
}

func groupKey(item MediaItem) (string, string) {
	switch item.Kind {
	case "music":
		title := item.Collection
		if title == "" {
			title = "Music"
		}
		return "music\x00" + title, title
	case "television":
		title := item.Collection
		if title == "" {
			title = "Television"
		}
		return "television\x00" + title, title
	case "sheet-music":
		title := item.Creator
		if title == "" {
			title = "Sheet music"
		}
		return "sheet-music\x00" + title, title
	case "literature":
		return "literature\x00" + item.Path, item.Title
	default:
		return "movie\x00" + item.Path, item.Title
	}
}

func groupDescription(g MediaGroup) string {
	switch g.Kind {
	case "music":
		return countNoun(len(g.Items), "track", "tracks")
	case "television":
		return countNoun(len(g.Items), "episode", "episodes")
	case "sheet-music":
		return countNoun(len(g.Items), "score", "scores")
	case "literature":
		if len(g.Items) == 1 && g.Items[0].Creator != "" {
			return g.Items[0].Creator
		}
		return countNoun(len(g.Items), "book", "books")
	default:
		if len(g.Items) == 0 {
			return "Public-domain film"
		}
		item := g.Items[0]
		var bits []string
		if item.Year != "" {
			bits = append(bits, item.Year)
		}
		if item.Creator != "" {
			bits = append(bits, item.Creator)
		}
		if len(bits) == 0 {
			return "Public-domain film"
		}
		return strings.Join(bits, " · ")
	}
}

func countNoun(n int, singular, plural string) string {
	if n == 1 {
		return "1 " + singular
	}
	return fmt.Sprintf("%d %s", n, plural)
}

func kindOrder(kind string) int {
	switch kind {
	case "music":
		return 0
	case "movie":
		return 1
	case "television":
		return 2
	case "sheet-music":
		return 3
	case "literature":
		return 4
	default:
		return 9
	}
}

func kindFromRel(rel string) string {
	first, rest, ok := strings.Cut(rel, "/")
	if ok && rest != "" {
		switch first {
		case "music":
			return "music"
		case "movies":
			return "movie"
		case "television":
			return "television"
		case "sheet-music":
			return "sheet-music"
		case "literature":
			if strings.EqualFold(path.Ext(rel), ".pdf") {
				return "literature"
			}
		}
	}
	if kind, ok := mediaExtKind[strings.ToLower(path.Ext(rel))]; ok {
		return kind
	}
	return "movie"
}

func folderLabel(rel, skip, fallback string) string {
	parts := strings.Split(rel, "/")
	if len(parts) >= 3 && parts[0] == skip {
		return humanizeTokens(strings.FieldsFunc(parts[1], func(r rune) bool {
			return r == '-' || r == '_'
		}))
	}
	return fallback
}

func titleFromMediaName(rel string) string {
	base := strings.TrimSuffix(path.Base(rel), path.Ext(rel))
	base = strings.ReplaceAll(base, "_", " ")
	base = strings.ReplaceAll(base, "-", " ")
	base = strings.Join(strings.Fields(base), " ")
	if base == "" {
		return path.Base(rel)
	}
	return base
}

func mediaURL(rel string) string {
	parts := strings.Split(rel, "/")
	escaped := make([]string, len(parts))
	for i, part := range parts {
		escaped[i] = url.PathEscape(part)
	}
	return "/media/" + strings.Join(escaped, "/")
}

func allowedMediaExt(rel string) bool {
	_, ok := mediaExtKind[strings.ToLower(path.Ext(rel))]
	return ok
}

func knownMediaKind(kind string) bool {
	switch kind {
	case "music", "movie", "television", "sheet-music", "literature":
		return true
	default:
		return false
	}
}

func cleanMediaRel(name string) string {
	name = filepath.ToSlash(strings.TrimSpace(name))
	if name == "" || strings.HasPrefix(name, "/") || strings.Contains(name, "\x00") {
		return ""
	}
	cleaned := path.Clean(name)
	if cleaned == "." || cleaned == ".." || strings.HasPrefix(cleaned, "../") || strings.Contains(cleaned, "/../") {
		return ""
	}
	return cleaned
}

func slug(text string) string {
	var b strings.Builder
	dash := false
	for _, r := range strings.ToLower(text) {
		if unicode.IsLetter(r) || unicode.IsDigit(r) {
			b.WriteRune(r)
			dash = false
			continue
		}
		if !dash && b.Len() > 0 {
			b.WriteByte('-')
			dash = true
		}
	}
	out := strings.Trim(b.String(), "-")
	if out == "" {
		return "item"
	}
	return out
}
