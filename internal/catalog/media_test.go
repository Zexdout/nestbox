package catalog

import (
	"os"
	"path/filepath"
	"testing"
)

func TestCategoryLiterature(t *testing.T) {
	got := categoryFromRel("media/literature/gutenberg_en_lcc-pr_2026-03.zim")
	if got != "literature" {
		t.Fatalf("literature category = %q", got)
	}
}

func TestScanMediaGroupsAndDroppedFiles(t *testing.T) {
	dir := t.TempDir()
	root := filepath.Join(dir, "media")
	mustMkdir(t, filepath.Join(root, "music", "musopen-chopin"))
	mustMkdir(t, filepath.Join(root, "movies", "nosferatu"))
	mustMkdir(t, filepath.Join(root, "television", "life"))
	mustMkdir(t, filepath.Join(root, "sheet-music", "BachJS"))
	mustMkdir(t, filepath.Join(root, "literature"))

	writeFile(t, filepath.Join(root, "music", "musopen-chopin", "prelude.mp3"), "mp3")
	writeFile(t, filepath.Join(root, "music", "musopen-chopin", "waltz.mp3"), "mp3")
	writeFile(t, filepath.Join(root, "movies", "nosferatu", "Nosferatu.mp4"), "mp4")
	writeFile(t, filepath.Join(root, "television", "life", "s01e02-b.mp4"), "ep")
	writeFile(t, filepath.Join(root, "television", "life", "s01e01-a.mp4"), "ep")
	writeFile(t, filepath.Join(root, "sheet-music", "BachJS", "prelude.pdf"), "pdf")
	writeFile(t, filepath.Join(root, "sheet-music", "extra.pdf"), "pdf")
	writeFile(t, filepath.Join(root, "literature", "gutenberg_en_lcc-pr_2026-03.zim"), "zim")
	writeFile(t, filepath.Join(root, "literature", "Pride and Prejudice.pdf"), "pdf")
	writeFile(t, filepath.Join(root, "catalog.json"), `{
	  "items": [
	    {
	      "id": "waltz",
	      "title": "Waltz in A flat",
	      "creator": "Frédéric Chopin",
	      "collection": "Chopin",
	      "kind": "music",
	      "filename": "music/musopen-chopin/waltz.mp3",
	      "rights": "Public domain"
	    },
	    {
	      "id": "prelude",
	      "title": "Prelude Op. 28 No. 1",
	      "creator": "Frédéric Chopin",
	      "collection": "Chopin",
	      "kind": "music",
	      "filename": "music/musopen-chopin/prelude.mp3",
	      "rights": "Public domain"
	    },
	    {
	      "id": "nosferatu",
	      "title": "Nosferatu",
	      "creator": "F. W. Murnau",
	      "year": "1922",
	      "kind": "movie",
	      "filename": "movies/nosferatu/Nosferatu.mp4",
	      "rights": "Public domain"
	    },
	    {
	      "id": "ep2",
	      "title": "Episode 2",
	      "collection": "Life with Elizabeth",
	      "kind": "television",
	      "filename": "television/life/s01e02-b.mp4"
	    },
	    {
	      "id": "ep1",
	      "title": "Episode 1",
	      "collection": "Life with Elizabeth",
	      "kind": "television",
	      "filename": "television/life/s01e01-a.mp4"
	    },
	    {
	      "id": "bach",
	      "title": "Prelude 1",
	      "creator": "J. S. Bach",
	      "kind": "sheet-music",
	      "filename": "sheet-music/BachJS/prelude.pdf"
	    },
	    {
	      "id": "missing",
	      "title": "Gone",
	      "kind": "movie",
	      "filename": "movies/missing.mp4"
	    },
	    {
	      "id": "escape",
	      "title": "Nope",
	      "kind": "movie",
	      "filename": "../secret.mp4"
	    }
	  ]
	}`)

	groups, err := ScanMedia(dir)
	if err != nil {
		t.Fatal(err)
	}

	byKind := map[string][]MediaGroup{}
	for _, g := range groups {
		byKind[g.Kind] = append(byKind[g.Kind], g)
	}
	if len(byKind["music"]) != 1 || byKind["music"][0].Title != "Chopin" {
		t.Fatalf("music groups = %+v", byKind["music"])
	}
	if byKind["music"][0].Description != "2 tracks" {
		t.Fatalf("music description = %q", byKind["music"][0].Description)
	}
	if byKind["music"][0].Items[0].Title != "Prelude Op. 28 No. 1" {
		t.Fatalf("track order = %+v", byKind["music"][0].Items)
	}
	if len(byKind["movie"]) != 1 || byKind["movie"][0].Title != "Nosferatu" {
		t.Fatalf("movies = %+v", byKind["movie"])
	}
	if byKind["movie"][0].Description != "1922 · F. W. Murnau" {
		t.Fatalf("movie description = %q", byKind["movie"][0].Description)
	}
	tv := byKind["television"]
	if len(tv) != 1 || tv[0].Title != "Life with Elizabeth" || tv[0].Description != "2 episodes" {
		t.Fatalf("television = %+v", tv)
	}
	if tv[0].Items[0].Path != "television/life/s01e01-a.mp4" {
		t.Fatalf("episode order = %+v", tv[0].Items)
	}
	sheets := byKind["sheet-music"]
	if len(sheets) != 2 {
		t.Fatalf("sheet groups = %+v", sheets)
	}
	foundExtra := false
	for _, g := range sheets {
		for _, item := range g.Items {
			if item.Path == "sheet-music/extra.pdf" {
				foundExtra = true
			}
			if stringsHas(item.Path, "literature") || stringsHas(item.Title, "Gone") || stringsHas(item.Title, "Nope") {
				t.Fatalf("unexpected item %+v", item)
			}
		}
	}
	if !foundExtra {
		t.Fatal("dropped-in score was not listed")
	}
	books := byKind["literature"]
	if len(books) != 1 || books[0].Title != "Pride and Prejudice" || books[0].Description != "1 book" {
		t.Fatalf("literature = %+v", books)
	}
	if books[0].Items[0].Path != "literature/Pride and Prejudice.pdf" {
		t.Fatalf("literature item = %+v", books[0].Items)
	}
}

func TestScanMediaSkipsAppleDoubleFiles(t *testing.T) {
	dir := t.TempDir()
	root := filepath.Join(dir, "media", "movies", "nosferatu")
	mustMkdir(t, root)
	writeFile(t, filepath.Join(root, "Nosferatu.mp4"), "mp4")
	writeFile(t, filepath.Join(root, "._Nosferatu.mp4"), "appledouble")
	groups, err := ScanMedia(dir)
	if err != nil {
		t.Fatal(err)
	}
	if len(groups) != 1 || len(groups[0].Items) != 1 || groups[0].Items[0].Path != "movies/nosferatu/Nosferatu.mp4" {
		t.Fatalf("groups = %+v", groups)
	}
}

func TestScanMediaMissingDir(t *testing.T) {
	groups, err := ScanMedia(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	if len(groups) != 0 {
		t.Fatalf("groups = %+v", groups)
	}
}

func mustMkdir(t *testing.T, path string) {
	t.Helper()
	if err := os.MkdirAll(path, 0o755); err != nil {
		t.Fatal(err)
	}
}

func writeFile(t *testing.T, path, body string) {
	t.Helper()
	if err := os.WriteFile(path, []byte(body), 0o644); err != nil {
		t.Fatal(err)
	}
}

func stringsHas(s, sub string) bool {
	return len(s) >= len(sub) && (s == sub || len(sub) == 0 || contains(s, sub))
}

func contains(s, sub string) bool {
	for i := 0; i+len(sub) <= len(s); i++ {
		if s[i:i+len(sub)] == sub {
			return true
		}
	}
	return false
}
