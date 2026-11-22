package catalog

import "testing"

func TestMapID(t *testing.T) {
	if got := mapID("oregon.pmtiles"); got != "oregon" {
		t.Fatalf("mapID = %q", got)
	}
	if got := mapID("oregon_2026-11.pmtiles"); got != "oregon" {
		t.Fatalf("mapID dated = %q", got)
	}
}
