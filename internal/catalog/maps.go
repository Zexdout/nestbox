package catalog

import (
	"os"
	"path/filepath"
	"sort"
	"strings"
)

type Map struct {
	ID          string     `json:"id"`
	Title       string     `json:"title"`
	Description string     `json:"description"`
	Filename    string     `json:"filename"`
	Path        string     `json:"path"`
	SizeBytes   int64      `json:"sizeBytes"`
	TilesURL    string     `json:"tilesURL"`
	Center      [2]float64 `json:"center"`
	Zoom        float64    `json:"zoom"`
	Bounds      [4]float64 `json:"bounds"`
}

type knownMap struct {
	Title       string
	Description string
	Center      [2]float64
	Zoom        float64
	Bounds      [4]float64
}

// Bounds are west, south, east, north. Center is longitude, latitude.
var knownMaps = map[string]knownMap{
	"oregon": {
		Title:       "Oregon",
		Description: "Streets, water, and places from OpenStreetMap.",
		Center:      [2]float64{-120.55, 43.80},
		Zoom:        6.4,
		Bounds:      [4]float64{-124.85, 41.92, -116.40, 46.35},
	},
	"washington": {
		Title:       "Washington",
		Description: "Streets, water, and places from OpenStreetMap.",
		Center:      [2]float64{-120.70, 47.40},
		Zoom:        6.5,
		Bounds:      [4]float64{-124.85, 45.50, -116.90, 49.05},
	},
	"idaho": {
		Title:       "Idaho",
		Description: "Streets, water, and places from OpenStreetMap.",
		Center:      [2]float64{-114.60, 45.40},
		Zoom:        6.1,
		Bounds:      [4]float64{-117.30, 41.98, -111.00, 49.05},
	},
	"california": {
		Title:       "California",
		Description: "Streets, water, and places from OpenStreetMap.",
		Center:      [2]float64{-119.40, 37.20},
		Zoom:        5.6,
		Bounds:      [4]float64{-124.50, 32.50, -114.10, 42.05},
	},
}

func ScanMaps(contentDir string) ([]Map, error) {
	dir := filepath.Join(contentDir, "maps")
	entries, err := os.ReadDir(dir)
	if err != nil {
		if os.IsNotExist(err) {
			return nil, nil
		}
		return nil, err
	}
	var maps []Map
	for _, ent := range entries {
		if ent.IsDir() || hiddenName(ent.Name()) || !strings.EqualFold(filepath.Ext(ent.Name()), ".pmtiles") {
			continue
		}
		info, err := ent.Info()
		if err != nil {
			continue
		}
		id := mapID(ent.Name())
		meta, ok := knownMaps[id]
		if !ok {
			meta = knownMap{
				Title:       humanizeTokens(strings.Split(id, "_")),
				Description: "Offline OpenStreetMap tiles.",
				Center:      [2]float64{-120.55, 43.80},
				Zoom:        6,
				Bounds:      [4]float64{-180, -85, 180, 85},
			}
		}
		maps = append(maps, Map{
			ID:          id,
			Title:       meta.Title,
			Description: meta.Description,
			Filename:    ent.Name(),
			Path:        filepath.ToSlash(filepath.Join("maps", ent.Name())),
			SizeBytes:   info.Size(),
			TilesURL:    "/maps/" + ent.Name(),
			Center:      meta.Center,
			Zoom:        meta.Zoom,
			Bounds:      meta.Bounds,
		})
	}
	sort.Slice(maps, func(i, j int) bool {
		oi, oj := mapOrder(maps[i].ID), mapOrder(maps[j].ID)
		if oi != oj {
			return oi < oj
		}
		return maps[i].Title < maps[j].Title
	})
	return maps, nil
}

func mapOrder(id string) int {
	switch id {
	case "oregon":
		return 0
	case "washington":
		return 1
	case "idaho":
		return 2
	case "california":
		return 3
	default:
		return 10
	}
}

func mapID(filename string) string {
	base := strings.TrimSuffix(filename, filepath.Ext(filename))
	base = strings.ToLower(base)
	base = dateSuffix.ReplaceAllString(base, "")
	return base
}
