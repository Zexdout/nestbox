package catalog

import (
	"os"
	"path/filepath"
	"regexp"
	"strings"
)

var dateSuffix = regexp.MustCompile(`_\d{4}-\d{2}$`)

type Book struct {
	ID          string `json:"id"`
	Title       string `json:"title"`
	Description string `json:"description"`
	Filename    string `json:"filename"`
	Path        string `json:"path"`
	SizeBytes   int64  `json:"sizeBytes"`
	ViewerURL   string `json:"viewerURL"`
	ContentURL  string `json:"contentURL"`
}

func Scan(contentDir string) ([]Book, error) {
	var books []Book
	err := filepath.Walk(contentDir, func(path string, info os.FileInfo, err error) error {
		if err != nil {
			if os.IsNotExist(err) {
				return nil
			}
			return err
		}
		if info.IsDir() {
			return nil
		}
		if !strings.EqualFold(filepath.Ext(info.Name()), ".zim") {
			return nil
		}
		rel, err := filepath.Rel(contentDir, path)
		if err != nil {
			rel = info.Name()
		}
		id := zimName(info.Name())
		books = append(books, Book{
			ID:          id,
			Title:       TitleFromFilename(info.Name()),
			Description: describeFilename(info.Name()),
			Filename:    info.Name(),
			Path:        filepath.ToSlash(rel),
			SizeBytes:   info.Size(),
			ViewerURL:   "/wiki/viewer#" + id,
			ContentURL:  "/wiki/content/" + id,
		})
		return nil
	})
	if err != nil && !os.IsNotExist(err) {
		return nil, err
	}
	return books, nil
}

func ZIMPaths(books []Book, contentDir string) []string {
	out := make([]string, 0, len(books))
	for _, b := range books {
		out = append(out, filepath.Join(contentDir, filepath.FromSlash(b.Path)))
	}
	return out
}

func zimName(filename string) string {
	base := strings.TrimSuffix(filename, filepath.Ext(filename))
	base = strings.ToLower(base)
	base = strings.ReplaceAll(base, " ", "_")
	base = strings.ReplaceAll(base, "+", "plus")
	alias := dateSuffix.ReplaceAllString(base, "")
	if alias != "" {
		return alias
	}
	return base
}

func TitleFromFilename(filename string) string {
	base := strings.TrimSuffix(filename, filepath.Ext(filename))
	base = dateSuffix.ReplaceAllString(base, "")
	parts := strings.Split(base, "_")
	if len(parts) == 0 {
		return filename
	}

	switch parts[0] {
	case "wikipedia":
		return wikipediaTitle(parts[1:])
	default:
		return humanizeTokens(parts)
	}
}

func wikipediaTitle(rest []string) string {
	lang := ""
	flavour := []string{}
	simple := false
	for _, p := range rest {
		switch p {
		case "en":
			lang = "English"
		case "simple":
			simple = true
			lang = "Simple English"
		case "all", "nopic", "maxi", "mini", "100":
			flavour = append(flavour, p)
		default:
			if lang == "" && len(p) <= 3 {
				lang = strings.ToUpper(p)
			} else {
				flavour = append(flavour, p)
			}
		}
	}
	title := "Wikipedia"
	if simple {
		title = "Simple English Wikipedia"
		lang = ""
	}
	var extra []string
	if lang != "" && !simple {
		extra = append(extra, lang)
	}
	extra = append(extra, flavourLabels(flavour)...)
	if len(extra) == 0 {
		return title
	}
	return title + " (" + strings.Join(extra, ", ") + ")"
}

func flavourLabels(parts []string) []string {
	var out []string
	for _, p := range parts {
		switch p {
		case "mini":
			out = append(out, "summaries")
		case "nopic":
			out = append(out, "text only")
		case "maxi":
			out = append(out, "full")
		case "100":
			out = append(out, "top 100")
		case "all":
			// omit; implied
		default:
			out = append(out, strings.ReplaceAll(p, "-", " "))
		}
	}
	return out
}

func humanizeTokens(parts []string) string {
	for i, p := range parts {
		if p == "" {
			continue
		}
		parts[i] = strings.ToUpper(p[:1]) + p[1:]
	}
	return strings.Join(parts, " ")
}

func describeFilename(filename string) string {
	base := strings.ToLower(strings.TrimSuffix(filename, filepath.Ext(filename)))
	switch {
	case strings.Contains(base, "mini"):
		return "Article introductions and infoboxes."
	case strings.Contains(base, "nopic"):
		return "Full articles without images."
	case strings.Contains(base, "100"):
		return "The hundred most-read Wikipedia topics."
	default:
		return "Offline snapshot for reading without a network."
	}
}
