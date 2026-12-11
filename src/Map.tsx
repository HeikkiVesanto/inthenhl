import { useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import type { Feature, Point } from "geojson";
import { cameraPoints, playerCameraPoints } from "./camera";
import { connectionPath } from "./routes";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";
import { birthplaceKey, type Player, type Team, type Filters } from "./model";
maplibregl.setWorkerUrl(workerUrl);

type Props = {
  projection?: "mercator" | "arctic";
  players: Player[];
  teams: Team[];
  mode: Filters["mode"];
  country: string;
  teamFilter: string;
  selected: number | null;
  highlighted: Set<number>;
  resetKey: number;
  onCity: (id: number) => void;
  onTeam: (id: string) => void;
};
export default function HockeyMap({
  projection = "mercator",
  players,
  teams,
  mode,
  country,
  teamFilter,
  selected,
  highlighted,
  resetKey,
  onCity,
  onTeam,
}: Props) {
  const [ready, setReady] = useState(0);
  const [mapError, setMapError] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const fitKey = useRef("");
  const tooltip = useRef<maplibregl.Popup | null>(null);
  const callbacks = useRef({ onCity, onTeam });
  callbacks.current = { onCity, onTeam };
  useEffect(() => {
    let cancelled = false;
    let dispose: (() => void) | undefined;
    const initialize = async () => {
      const style = projection === "arctic"
        ? await import("./arctic-demo").then(module => { module.prepareArctic(); return module.arcticStyle(); })
        : "https://tiles.openfreemap.org/styles/dark";
      if (cancelled || !container.current) return;
      if (projection === "mercator") maplibregl.setWorkerUrl(workerUrl);
      let m: maplibregl.Map;
      try {
        m = new maplibregl.Map({
          container: container.current,
          style,
          center: [5, 52],
          zoom: 0.8,
          minZoom: 0,
          bearing: 0,
          pitch: 0,
          minPitch: 0,
          maxPitch: 0,
          dragRotate: false,
          pitchWithRotate: false,
          touchPitch: false,
          renderWorldCopies: false,
          attributionControl: { compact: true },
        });
      } catch {
        setMapError(true);
        return;
      }
      m.touchZoomRotate.disableRotation();
      m.keyboard.disableRotation();
      map.current = m;
      fitKey.current = "";
      setReady(value => value + 1);
      const popup = new maplibregl.Popup({
        closeButton: false,
        closeOnClick: false,
        offset: 14,
        maxWidth: "280px",
        className: "map-tooltip",
      });
      tooltip.current = popup;
      let tooltipText = "";
      m.on("movestart", () => popup.remove());
      m.setMissingStyleImageResolver((id) => {
        if (id !== "circle-11" || m.hasImage(id)) return;
        const size = 11;
        const data = new Uint8Array(size * size * 4);
        for (let y = 0; y < size; y++) {
          for (let x = 0; x < size; x++) {
            const offset = (y * size + x) * 4;
            const distance = Math.hypot(x - 5, y - 5);
            data[offset] = data[offset + 1] = data[offset + 2] = 255;
            data[offset + 3] = Math.round(
              255 * Math.max(0, Math.min(1, 5 - distance)),
            );
          }
        }
        m.addImage(id, { width: size, height: size, data });
      });
      m.addControl(
        new maplibregl.NavigationControl({ showCompass: false }),
        "bottom-right",
      );
      m.on("load", () => {
        m.addSource("hockey", {
          type: "geojson",
          data: { type: "FeatureCollection", features: [] },
        });
        m.addLayer({
          id: "routes",
          type: "line",
          source: "hockey",
          filter: ["==", ["get", "kind"], "route"],
          paint: {
            "line-color": ["case", ["get", "selected"], "#d4ff5d", "#83d5e0"],
            "line-width": ["case", ["get", "selected"], 3, 1.2],
            "line-opacity": ["case", ["get", "selected"], 1, 0.42],
          },
        });
        m.addLayer({
          id: "point-labels",
          type: "symbol",
          source: "hockey",
          minzoom: 6,
          filter: ["!=", ["get", "kind"], "route"],
          layout: {
            "text-field": ["get", "label"],
            "text-font": ["Noto Sans Regular"],
            "text-size": 12,
            "text-max-width": 12,
            "text-variable-anchor": ["top", "bottom", "left", "right"],
            "text-radial-offset": 1.2,
            "symbol-sort-key": ["case", ["get", "selected"], 0, ["==", ["get", "kind"], "team"], 1, 2],
          },
          paint: {
            "text-color": ["case", ["==", ["get", "empty"], true], "#b0bac1", ["==", ["get", "kind"], "team"], "#d4ff5d", "#ff8991"],
            "text-halo-color": "#101c25",
            "text-halo-width": 2,
          },
        });
        m.addLayer({
          id: "points",
          type: "circle",
          source: "hockey",
          filter: ["!=", ["get", "kind"], "route"],
          layout: {
            "circle-sort-key": ["+", ["case", ["==", ["get", "kind"], "team"], 10, 0], ["case", ["get", "selected"], 1, 0]],
          },
          paint: {
            "circle-radius": [
              "case",
              ["==", ["get", "empty"], true],
              2.5,
              ["+",
                ["case", ["==", ["get", "kind"], "team"], 4, 3.5],
                ["interpolate", ["linear"], ["get", "count"], 1, 0, 3, 1.5, 8, 3.5, 15, 5.5],
                ["case", ["get", "selected"], 1.25, 0],
              ],
            ],
            "circle-color": [
              "case",
              ["==", ["get", "empty"], true],
              "#89949c",
              ["get", "selected"],
              ["case", ["==", ["get", "kind"], "team"], "#368b3d", "#b72e3d"],
              ["==", ["get", "kind"], "team"],
              "#d4ff5d",
              "#ff5b66",
            ],
            "circle-stroke-color": ["case", ["get", "selected"], "#ffffff", "#101c25"],
            "circle-stroke-width": ["case", ["get", "selected"], 3, ["==", ["get", "empty"], true], 1, 2],
          },
        });
        // Give fingers a 48px target without enlarging the visible dots.
        // Resolve overlapping targets by distance to their actual point.
        m.on("click", (e) => {
          const radius = window.matchMedia("(pointer: coarse), (max-width: 650px)").matches ? 24 : 12;
          const candidates = m.queryRenderedFeatures(
            [[e.point.x - radius, e.point.y - radius], [e.point.x + radius, e.point.y + radius]],
            {layers: ["points"]},
          ).flatMap(feature => {
            if (feature.geometry.type !== "Point") return [];
            const point = m.project(feature.geometry.coordinates as [number, number]);
            const distance = Math.hypot(point.x - e.point.x, point.y - e.point.y);
            return distance <= radius ? [{feature, distance}] : [];
          }).sort((a, b) => a.distance - b.distance);
          const hit = candidates[0]?.feature ?? m.queryRenderedFeatures(e.point, {layers: ["point-labels"]})[0];
          const p = hit?.properties;
          if (p?.kind === "team") callbacks.current.onTeam(String(p.id));
          else if (p?.id) callbacks.current.onCity(Number(p.id));
        });
        m.on("mousemove", "points", (e) => {
          const text = e.features?.[0]?.properties?.tooltip;
          if (typeof text !== "string") return;
          m.getCanvas().style.cursor = "pointer";
          if (text !== tooltipText) {
            const content = document.createElement("div");
            const title = document.createElement("strong");
            const [heading, ...details] = text.split("\n");
            title.textContent = heading;
            content.append(title, document.createTextNode("\n" + details.join("\n")));
            popup.setDOMContent(content);
            tooltipText = text;
          }
          popup.setLngLat(e.lngLat);
          if (!popup.isOpen()) popup.addTo(m);
        });
        m.on("mouseleave", "points", () => {
          m.getCanvas().style.cursor = "";
          popup.remove();
        });
      });
      return () => {
        popup.remove();
        tooltip.current = null;
        m.remove();
        map.current = null;
      };
    };
    void initialize().then(cleanup => {dispose = cleanup; if (cancelled) dispose?.();})
      .catch(() => {if (!cancelled) setMapError(true);});
    return () => {cancelled = true; dispose?.();};
  }, [projection]);
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const update = () => {
      const source = m.getSource("hockey") as
        maplibregl.GeoJSONSource | undefined;
      if (!source) return;
      tooltip.current?.remove();
      m.getCanvas().style.cursor = "";
      const features: Feature[] = [];
      const byTeam = new Map(teams.map((t) => [t.id, t]));
      const present = new Set(players.map((p) => p.team));
      const teamCounts = new Map<string, number>();
      for (const player of players) teamCounts.set(player.team, (teamCounts.get(player.team) || 0) + 1);
      const birthplaceNames = new Map<string, string[]>();
      const birthplaceLabelIds = new Map<string, number>();
      for (const player of players) {
        if (!player.birthplace) continue;
        const key = birthplaceKey(player);
        const names = birthplaceNames.get(key) || [];
        names.push(player.name);
        birthplaceNames.set(key, names);
        if (!birthplaceLabelIds.has(key) || player.id === selected) birthplaceLabelIds.set(key, player.id);
      }
      if (mode === "arenas" || mode === "connections" || selected !== null) {
        for (const t of teams.filter(
          (t) =>
            (teamFilter === "all" || t.id === teamFilter) &&
            (mode !== "birthplaces" ||
              players.some((p) => p.id === selected && p.team === t.id)),
        ))
          features.push({
            type: "Feature",
            geometry: { type: "Point", coordinates: t.coordinates },
            properties: {
              kind: "team",
              label: t.name,
              id: t.id,
              empty: !present.has(t.id),
              count: teamCounts.get(t.id) || 0,
              tooltip: `${t.name}\n${t.arena} · ${t.city}\n${teamCounts.get(t.id) || 0} matching players`,
              selected: players.some(
                (p) => (p.id === selected || highlighted.has(p.id)) && p.team === t.id,
              ),
            },
          });
      }
      if (mode !== "arenas" || selected !== null) {
        for (const p of players) {
          if (!p.birthplace || (mode === "arenas" && p.id !== selected))
            continue;
          const names = birthplaceNames.get(birthplaceKey(p)) || [p.name];
          const namesLabel = names.slice(0, 4).join("\n") + (names.length > 4 ? `\n+${names.length - 4} more players` : "");
          features.push({
            type: "Feature",
            geometry: { type: "Point", coordinates: p.birthplace },
            properties: {
              kind: "birthplace",
              label: birthplaceLabelIds.get(birthplaceKey(p)) === p.id ? p.birthCity || "Birthplace" : "",
              id: p.id,
              count: names.length,
              tooltip: `${[p.birthCity, p.birthStateProvince, p.birthCountry].filter(Boolean).join(", ") || "Birthplace"}\n${namesLabel}`,
              selected: p.id === selected || highlighted.has(p.id),
            },
          });
          const team = byTeam.get(p.team);
          if (mode === "connections" && team)
            features.push({
              type: "Feature",
              geometry: {
                type: "MultiLineString",
                coordinates: connectionPath(p.birthplace, team.coordinates, projection),
              },
              properties: {
                kind: "route",
                id: p.id,
                selected: p.id === selected || highlighted.has(p.id),
              },
            });
        }
      }
      source.setData({ type: "FeatureCollection", features });
      const overview = cameraPoints(
        mode,
        country,
        features
          .filter((f) => f.geometry.type === "Point")
          .map((f) => ({
            kind: String(f.properties?.kind),
            empty: Boolean(f.properties?.empty),
            coordinates: (f.geometry as Point).coordinates,
          })),
      );
      const selectedRoute = features.find(f => f.properties?.kind === "route" && f.properties?.id === selected);
      const routeCoordinates = selectedRoute?.geometry.type === "MultiLineString" ? selectedRoute.geometry.coordinates : [];
      const points = playerCameraPoints(mode, players.find(p => p.id === selected), teams, routeCoordinates) ?? overview;
      const key =
        mode + ":" + selected + ":" + country + ":" + teamFilter + ":" + resetKey + ":" + players.map((p) => p.id).join(",");
      if (points.length && fitKey.current !== key) {
        fitKey.current = key;
        const bounds = new maplibregl.LngLatBounds();
        // Preserve west-to-east geography across the Atlantic instead of wrapping Russia.
        for (const point of points) bounds.extend([point[0], point[1]]);
        const mobile = window.matchMedia("(max-width: 650px)").matches;
        const padding = mobile
          ? {top: 70, bottom: 35, left: 25, right: 25}
          : {top: 150, bottom: 70, left: 50, right: 50};
        const detail = selected !== null ? container.current?.parentElement?.querySelector(".detail")?.getBoundingClientRect() : null;
        if (detail && !mobile) {
          if (m.getCanvas().clientWidth > 700) padding.left = Math.min(detail.width + 50, m.getCanvas().clientWidth * 0.6);
          else padding.bottom = Math.min(detail.height + 80, m.getCanvas().clientHeight * 0.55);
        }
        m.fitBounds(bounds, {
          padding,
          maxZoom: selected !== null ? 8 : 5,
          duration: 500,
        });
      }
    };
    if (m.getSource("hockey")) update();
    else m.once("load", update);
    return () => {
      m.off("load", update);
    };
  }, [players, teams, mode, country, teamFilter, selected, highlighted, resetKey, ready]);
  return (
    <>
      <div
        className="map"
        ref={container}
        aria-label="Interactive map of NHL arenas and player birthplaces"
      />
      {mapError && (
        <div className="map-fallback" role="status">
          The map is unavailable in this browser. You can still explore players
          in the roster.
        </div>
      )}
    </>
  );
}
