package catalog

import "testing"

func TestTitleFromFilename(t *testing.T) {
	cases := map[string]string{
		"wikipedia_en_100_mini_2026-04.zim":        "Wikipedia (English, top 100, summaries)",
		"wikipedia_en_simple_all_maxi_2026-05.zim": "Simple English Wikipedia (full)",
		"wikipedia_en_all_nopic_2026-06.zim":       "Wikipedia (English, text only)",
	}
	for in, want := range cases {
		if got := TitleFromFilename(in); got != want {
			t.Errorf("TitleFromFilename(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestZimName(t *testing.T) {
	got := zimName("wikipedia_en_100_mini_2026-04.zim")
	if got != "wikipedia_en_100_mini" {
		t.Fatalf("zimName = %q", got)
	}
}
