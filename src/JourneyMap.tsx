import { useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import type { Feature } from "geojson";
import type { JourneyStop } from "./journey";
import { connectionPath } from "./routes";
import { journeyLabelPositions } from "./journeyLabels";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";

maplibregl.setWorkerUrl(workerUrl);

type Props = { stops: JourneyStop[]; step: number; onStep: (step: number) => void };

export default function JourneyMap({ stops, step, onStep }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const callback = useRef(onStep);
  callback.current = onStep;
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!container.current) return;
    let m: maplibregl.Map;
    try {
      m = new maplibregl.Map({
        container: container.current,
        style: "https://tiles.openfreemap.org/styles/dark",
        center: [5, 52], zoom: 0.8, minZoom: 0,
        bearing: 0, pitch: 0, minPitch: 0, maxPitch: 0,
        dragRotate: false, pitchWithRotate: false, touchPitch: false,
        renderWorldCopies: false, attributionControl: { compact: true },
      });
    } catch {
      setError(true);
      return;
    }
    map.current = m;
    m.getCanvas().setAttribute("aria-label", "Career journey map");
    m.on("error", () => { if (!m.isStyleLoaded()) setError(true); });
    m.touchZoomRotate.disableRotation();
    m.keyboard.disableRotation();
    m.setMissingStyleImageResolver(id => {
      if (id !== "circle-11" || m.hasImage(id)) return;
      const size = 11;
      const data = new Uint8Array(size * size * 4);
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const offset = (y * size + x) * 4;
        data[offset] = data[offset + 1] = data[offset + 2] = 255;
        data[offset + 3] = Math.round(255 * Math.max(0, Math.min(1, 5 - Math.hypot(x - 5, y - 5))));
      }
      m.addImage(id, { width: size, height: size, data });
    });
    const popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 14, className: "map-tooltip" });
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");
    m.on("load", () => {
      m.addSource("journey", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      m.addLayer({ id: "journey-routes", type: "line", source: "journey", filter: ["==", ["get", "kind"], "route"], paint: {
        "line-color": ["case", ["get", "current"], "#f6d85b", "#83d5e0"], "line-width": 3,
      }});
      m.addLayer({ id: "journey-arrows", type: "symbol", source: "journey", filter: ["==", ["get", "kind"], "route"],
        layout: { "symbol-placement": "line", "symbol-spacing": 100, "text-field": "›", "text-font": ["Noto Sans Regular"], "text-size": 24, "text-rotation-alignment": "map", "text-keep-upright": false, "text-allow-overlap": true },
        paint: { "text-color": ["case", ["get", "current"], "#f6d85b", "#83d5e0"], "text-halo-color": "#101c25", "text-halo-width": 1 },
      });
      m.addLayer({ id: "journey-points", type: "circle", source: "journey", filter: ["==", ["get", "kind"], "point"],
        layout: { "circle-sort-key": ["case", ["get", "active"], 1, 0] },
        paint: {
          "circle-radius": 12,
          "circle-color": ["case", ["get", "future"], "#737e85", ["==", ["get", "league"], "Birthplace"], "#d94c55", ["==", ["get", "league"], "NHL"], "#91ce52", "#56bdcb"],
          "circle-stroke-color": ["case", ["get", "active"], "#ffffff", "#101c25"],
          "circle-stroke-width": ["case", ["get", "active"], 3, 1],
        },
      });
      m.on("click", e => {
        const radius = window.matchMedia("(pointer: coarse), (max-width: 650px)").matches ? 24 : 12;
        const nearest = m.queryRenderedFeatures([[e.point.x - radius, e.point.y - radius], [e.point.x + radius, e.point.y + radius]], { layers: ["journey-points"] })
          .flatMap(feature => {
            if (feature.geometry.type !== "Point") return [];
            const point = m.project(feature.geometry.coordinates as [number, number]);
            const distance = Math.hypot(point.x - e.point.x, point.y - e.point.y);
            return distance <= radius ? [{ feature, distance }] : [];
          }).sort((a, b) => a.distance - b.distance)[0];
        if (nearest) callback.current(Number(nearest.feature.properties.index));
      });
      m.on("mousemove", "journey-points", e => {
        const properties = e.features?.[0]?.properties;
        if (!properties) return;
        m.getCanvas().style.cursor = "pointer";
        const content = document.createElement("div");
        const title = document.createElement("strong");
        title.textContent = String(properties.name || "");
        content.append(title, document.createTextNode((properties.city ? " · " + properties.city : "") + (properties.fallbackFrom ? " · Using " + properties.fallbackFrom + " location" : "")));
        popup.setDOMContent(content).setLngLat(e.lngLat).addTo(m);
      });
      m.on("mouseleave", "journey-points", () => { m.getCanvas().style.cursor = ""; popup.remove(); });
      m.on("movestart", () => popup.remove());
      setReady(true);
    });
    return () => { popup.remove(); map.current = null; m.remove(); };
  }, []);

  useEffect(() => {
    const m = map.current;
    const source = m?.getSource("journey") as maplibregl.GeoJSONSource | undefined;
    if (!m || !source || !ready) return;
    const features: Feature[] = [];
    let activeRoute: number[][][] = [];
    // At shared locations show the active stop, otherwise the most recent visited
    // stop, or the first upcoming stop if none has been visited yet.
    const visible = new Map<string, number>();
    stops.forEach((stop, index) => {
      if (!stop.coordinates) return;
      const key = stop.coordinates.join(",");
      const old = visible.get(key);
      if (old === undefined || index === step || (old !== step && index <= step && (old > step || index > old))) visible.set(key, index);
    });
    stops.forEach((stop, index) => {
      if (stop.coordinates && visible.get(stop.coordinates.join(",")) === index) features.push({ type: "Feature", geometry: { type: "Point", coordinates: stop.coordinates }, properties: { kind: "point", index, name: stop.name, city: stop.city, league: stop.league, fallbackFrom: stop.fallbackFrom || "", future: index > step, active: index === step } });
      const previous = stops[index - 1];
      if (index > 0 && index <= step && previous?.coordinates && stop.coordinates && (previous.coordinates[0] !== stop.coordinates[0] || previous.coordinates[1] !== stop.coordinates[1])) {
        const route = connectionPath(previous.coordinates, stop.coordinates);
        if (index === step) activeRoute = route;
        features.push({ type: "Feature", geometry: { type: "MultiLineString", coordinates: route }, properties: { kind: "route", current: index === step } });
      }
    });
    source.setData({ type: "FeatureCollection", features });
    const active = stops[step]?.coordinates;
    if (step === 0 && active) {
      m.easeTo({ center: active, zoom: 7, duration: 500 });
      return;
    }
    const points: number[][] = active
      ? [active, ...(stops[step - 1]?.coordinates ? [stops[step - 1].coordinates!] : []), ...activeRoute.flat()]
      : stops.flatMap(stop => stop.coordinates ? [stop.coordinates] : []);
    if (points.length) {
      const bounds = new maplibregl.LngLatBounds();
      points.forEach(point => bounds.extend([point[0], point[1]]));
      m.fitBounds(bounds, { padding: 45, maxZoom: active ? 7 : 5, duration: 500 });
    }
  }, [stops, step, ready]);

  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const labels = stops.flatMap((stop, index) => {
      if (!stop.coordinates) return [];
      const element = document.createElement("div");
      element.className = "journey-label-anchor";
      const line = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      line.setAttribute("class", "journey-label-leader");
      const segment = document.createElementNS("http://www.w3.org/2000/svg", "line");
      line.append(segment);
      const button = document.createElement("button");
      button.type = "button";
      button.className = "journey-label";
      button.textContent = String(index);
      button.title = `${index}: ${stop.name}${stop.city ? " · " + stop.city : ""}${stop.fallbackFrom ? " · Using " + stop.fallbackFrom + " location" : ""}`;
      button.setAttribute("aria-label", button.title);
      button.setAttribute("aria-pressed", String(index === step));
      button.dataset.active = String(index === step);
      button.style.backgroundColor = index > step ? "#59656d" : stop.league === "Birthplace" ? "#b93440" : stop.league === "NHL" ? "#416e19" : "#236f7a";
      button.addEventListener("click", event => { event.stopPropagation(); callback.current(index); });
      element.append(line, button);
      const marker = new maplibregl.Marker({ element, anchor: "center" }).setLngLat(stop.coordinates).addTo(m);
      return [{ index, stop, marker, button, segment }];
    });
    const update = () => {
      const points = labels.map(({ index, stop }) => {
        const point = m.project(stop.coordinates!);
        return { index, x: point.x, y: point.y };
      });
      const positions = new Map(journeyLabelPositions(points, step).map(point => [point.index, point]));
      labels.forEach(({ index, button, segment }) => {
        const origin = points.find(point => point.index === index)!;
        const position = positions.get(index)!;
        const dx = position.x - origin.x, dy = position.y - origin.y;
        button.style.left = `${dx}px`;
        button.style.top = `${dy}px`;
        segment.setAttribute("x2", String(dx));
        segment.setAttribute("y2", String(dy));
      });
    };
    update();
    m.on("move", update);
    m.on("resize", update);
    return () => { m.off("move", update); m.off("resize", update); labels.forEach(({ marker }) => marker.remove()); };
  }, [stops, step, ready]);

  return <>
    <div className="journey-map" ref={container} aria-label="Career journey map" />
    {error && <div className="journey-map-error" role="status">The map is unavailable. You can still explore the timeline.</div>}
  </>;
}
