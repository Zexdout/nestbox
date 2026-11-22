import { useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import { PMTiles, Protocol } from "pmtiles";
import { layers, namedFlavor } from "@protomaps/basemaps";
import type { MapItem } from "./api";
import "maplibre-gl/dist/maplibre-gl.css";

let protocolReady = false;
const protocol = new Protocol();

function ensureProtocol() {
  if (protocolReady) return;
  maplibregl.addProtocol("pmtiles", protocol.tile);
  protocolReady = true;
}

export default function MapView({ map }: { map: MapItem }) {
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!container.current) return;
    ensureProtocol();

    const tiles = `${window.location.origin}${map.tilesURL}`;
    protocol.add(new PMTiles(tiles));
    const west = map.bounds[0];
    const south = map.bounds[1];
    const east = map.bounds[2];
    const north = map.bounds[3];
    const flavor = namedFlavor("light");
    const styleLayers = layers("protomaps", flavor, { lang: "en" });

    const instance = new maplibregl.Map({
      container: container.current,
      style: {
        version: 8,
        glyphs: "/map-assets/fonts/{fontstack}/{range}.pbf",
        sprite: "/map-assets/sprites/v4/light",
        sources: {
          protomaps: {
            type: "vector",
            url: "pmtiles://" + tiles,
            attribution:
              '<a href="https://openstreetmap.org">© OpenStreetMap</a> · <a href="https://protomaps.com">Protomaps</a>',
          },
        },
        layers: [
          { id: "background", type: "background", paint: { "background-color": flavor.background } },
          {
            id: "earth",
            type: "fill",
            source: "protomaps",
            "source-layer": "earth",
            paint: { "fill-color": flavor.earth },
          },
          {
            id: "water",
            type: "fill",
            source: "protomaps",
            "source-layer": "water",
            paint: { "fill-color": flavor.water },
          },
          {
            id: "roads",
            type: "line",
            source: "protomaps",
            "source-layer": "roads",
            paint: { "line-color": flavor.major, "line-width": 1.1 },
          },
        ],
      },
      center: map.center,
      zoom: map.zoom,
      maxBounds: [
        [west, south],
        [east, north],
      ],
      attributionControl: { compact: true },
    });
    instance.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");

    instance.on("load", () => {
      for (const layer of styleLayers) {
        if (instance.getLayer(layer.id)) continue;
        try {
          instance.addLayer(layer);
        } catch {
          // Skip style-spec features this MapLibre build cannot paint.
        }
      }
      instance.resize();
    });

    const resize = () => instance.resize();
    const observer = new ResizeObserver(resize);
    observer.observe(container.current);
    requestAnimationFrame(resize);

    return () => {
      observer.disconnect();
      instance.remove();
    };
  }, [map]);

  return <div className="map-pane" ref={container} role="region" aria-label={map.title} />;
}
