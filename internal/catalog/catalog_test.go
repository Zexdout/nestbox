package catalog

import (
	"os"
	"path/filepath"
	"testing"
)

func TestTitleFromFilename(t *testing.T) {
	cases := map[string]string{
		"wikipedia_en_100_mini_2026-04.zim":        "Wikipedia (English, top 100, summaries)",
		"wikipedia_en_simple_all_maxi_2026-05.zim": "Simple English Wikipedia (full)",
		"wikipedia_en_all_nopic_2026-06.zim":       "Wikipedia (English, text only)",
		"wikibooks_en_all_maxi_2026-01.zim":        "Wikibooks",
	}
	for in, want := range cases {
		if got := TitleFromFilename(in); got != want {
			t.Errorf("TitleFromFilename(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestTitleAndDescriptionKnown(t *testing.T) {
	title, desc := titleAndDescription("wikipedia_en_medicine_maxi_2026-01.zim")
	if title != "Wikipedia Medicine" {
		t.Errorf("title = %q", title)
	}
	if desc == "" {
		t.Fatal("expected a description")
	}
	title, desc = titleAndDescription("wikipedia_en_selection_maxi.zim")
	if title != "Wikipedia selection" {
		t.Errorf("selection title = %q", title)
	}
	if desc == "" {
		t.Fatal("expected a selection description")
	}
	title, _ = titleAndDescription("zimgit-food-preparation_en_2025-04.zim")
	if title != "Food preparation" {
		t.Errorf("food title = %q", title)
	}
}

func TestCategoryFromRel(t *testing.T) {
	if got := categoryFromRel("wikipedia/wikipedia_en_100_2026-08.zim"); got != "wikipedia" {
		t.Errorf("wikipedia category = %q", got)
	}
	if got := categoryFromRel("preparedness/wikibooks_en_all_maxi_2026-01.zim"); got != "preparedness" {
		t.Errorf("preparedness category = %q", got)
	}
	if got := categoryFromRel("orphan.zim"); got != "wikipedia" {
		t.Errorf("root zim category = %q", got)
	}
}

func TestZimName(t *testing.T) {
	got := zimName("wikipedia_en_100_mini_2026-04.zim")
	if got != "wikipedia_en_100_mini" {
		t.Fatalf("zimName = %q", got)
	}
}

func TestScanSkipsAppleDoubleFiles(t *testing.T) {
	dir := t.TempDir()
	wiki := filepath.Join(dir, "wikipedia")
	if err := os.MkdirAll(wiki, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(wiki, "wikipedia_en_selection_maxi.zim"), []byte("zim"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(wiki, "._wikipedia_en_selection_maxi.zim"), []byte("appledouble"), 0o644); err != nil {
		t.Fatal(err)
	}
	books, err := Scan(dir)
	if err != nil {
		t.Fatal(err)
	}
	if len(books) != 1 || books[0].Filename != "wikipedia_en_selection_maxi.zim" {
		t.Fatalf("books = %+v", books)
	}
}
