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
	Category    string `json:"category"`
	Filename    string `json:"filename"`
	Path        string `json:"path"`
	SizeBytes   int64  `json:"sizeBytes"`
	ViewerURL   string `json:"viewerURL"`
	ContentURL  string `json:"contentURL"`
}

type knownBook struct {
	Title       string
	Description string
}

var knownBooks = map[string]knownBook{
	"wikipedia_en_selection_maxi": {
		Title:       "Wikipedia selection",
		Description: "Important knowledge, survival, fun, world history, US history, earth science, inventions, and literature from English Wikipedia, with pictures.",
	},
	"wikipedia_en_medicine_maxi": {
		Title:       "Wikipedia Medicine",
		Description: "Medical articles from English Wikipedia.",
	},
	"wikipedia_en_medicine_mini": {
		Title:       "Wikipedia Medicine",
		Description: "Medical article introductions from English Wikipedia.",
	},
	"wikipedia_en_medicine_nopic": {
		Title:       "Wikipedia Medicine",
		Description: "Medical articles from English Wikipedia, without images.",
	},
	"wikibooks_en_all_maxi": {
		Title:       "Wikibooks",
		Description: "Textbooks, manuals, and the cookbook.",
	},
	"wikibooks_en_all_nopic": {
		Title:       "Wikibooks",
		Description: "Textbooks, manuals, and the cookbook, without images.",
	},
	"appropedia_en_all_maxi": {
		Title:       "Appropedia",
		Description: "Appropriate technology and growing food.",
	},
	"zimgit-water_en": {
		Title:       "Water",
		Description: "Finding, treating, and storing drinking water.",
	},
	"zimgit-food-preparation_en": {
		Title:       "Food preparation",
		Description: "Cooking, preserving, and handling food.",
	},
	"zimgit-medicine_en": {
		Title:       "Survival medicine",
		Description: "Field medicine and first aid.",
	},
	"zimgit-knots_en": {
		Title:       "Knots",
		Description: "Ropework with diagrams.",
	},
	"zimgit-post-disaster_en": {
		Title:       "After the disaster",
		Description: "Shelter, sanitation, and recovery after a disaster.",
	},
	"gutenberg_en_lcc-pn": {
		Title:       "Literature in general",
		Description: "Essays, drama, and literary criticism from Project Gutenberg.",
	},
	"gutenberg_en_lcc-pq": {
		Title:       "French, Italian, Spanish, and Portuguese literature",
		Description: "Public-domain literature in French, Italian, Spanish, and Portuguese, from Project Gutenberg.",
	},
	"gutenberg_en_lcc-pr": {
		Title:       "English literature",
		Description: "Public-domain English literature from Project Gutenberg.",
	},
	"gutenberg_en_lcc-ps": {
		Title:       "American literature",
		Description: "Public-domain American literature from Project Gutenberg.",
	},
	"gutenberg_en_lcc-pt": {
		Title:       "German, Dutch, and Scandinavian literature",
		Description: "Public-domain literature in German, Dutch, and Scandinavian languages, from Project Gutenberg.",
	},
	"gutenberg_en_lcc-pz": {
		Title:       "Fiction",
		Description: "Public-domain fiction and stories for young readers from Project Gutenberg.",
	},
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
		if hiddenName(info.Name()) {
			if info.IsDir() {
				return filepath.SkipDir
			}
			return nil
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
		title, description := titleAndDescription(info.Name())
		books = append(books, Book{
			ID:          id,
			Title:       title,
			Description: description,
			Category:    categoryFromRel(rel),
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

func hiddenName(name string) bool {
	return strings.HasPrefix(name, ".")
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

func categoryFromRel(rel string) string {
	rel = filepath.ToSlash(rel)
	first, rest, ok := strings.Cut(rel, "/")
	if !ok || rest == "" {
		return "wikipedia"
	}
	if first == "preparedness" {
		return "preparedness"
	}
	if first == "media" {
		second, _, _ := strings.Cut(rest, "/")
		if second == "literature" || rest == "literature" {
			return "literature"
		}
	}
	return "wikipedia"
}

func titleAndDescription(filename string) (string, string) {
	id := zimName(filename)
	if meta, ok := knownBooks[id]; ok {
		return meta.Title, meta.Description
	}
	return TitleFromFilename(filename), describeFilename(filename)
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
	case "wikibooks":
		return "Wikibooks"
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
	case strings.Contains(base, "medicine") && strings.Contains(base, "wikipedia"):
		return "Medical articles from English Wikipedia."
	case strings.Contains(base, "wikibooks"):
		return "Textbooks, manuals, and the cookbook."
	case strings.Contains(base, "appropedia"):
		return "Appropriate technology and growing food."
	case strings.Contains(base, "zimgit-water"):
		return "Finding, treating, and storing drinking water."
	case strings.Contains(base, "zimgit-food"):
		return "Cooking, preserving, and handling food."
	case strings.Contains(base, "zimgit-medicine"):
		return "Field medicine and first aid."
	case strings.Contains(base, "zimgit-knots"):
		return "Ropework with diagrams."
	case strings.Contains(base, "zimgit-post-disaster"):
		return "Shelter, sanitation, and recovery after a disaster."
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
