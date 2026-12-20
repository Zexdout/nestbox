package catalog

import (
	"os"
	"path/filepath"
	"testing"
)

func TestMapID(t *testing.T) {
	if got := mapID("oregon.pmtiles"); got != "oregon" {
		t.Fatalf("mapID = %q", got)
	}
	if got := mapID("oregon_2026-11.pmtiles"); got != "oregon" {
		t.Fatalf("mapID dated = %q", got)
	}
}

func TestScanMapsSkipsAppleDoubleFiles(t *testing.T) {
	dir := t.TempDir()
	mapsDir := filepath.Join(dir, "maps")
	if err := os.MkdirAll(mapsDir, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(mapsDir, "oregon.pmtiles"), []byte("map"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(mapsDir, "._oregon.pmtiles"), []byte("appledouble"), 0o644); err != nil {
		t.Fatal(err)
	}
	maps, err := ScanMaps(dir)
	if err != nil {
		t.Fatal(err)
	}
	if len(maps) != 1 || maps[0].Filename != "oregon.pmtiles" {
		t.Fatalf("maps = %+v", maps)
	}
}
