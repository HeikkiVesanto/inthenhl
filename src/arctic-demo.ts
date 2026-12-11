import * as maplibregl from "maplibre-gl";
import proj4 from "proj4";
import workerUrl from "./arctic-worker.ts?worker&url";

export const ARCTIC_CRS = "+proj=stere +lat_0=90 +lat_ts=70 +lon_0=-45 +datum=WGS84 +units=m +no_defs";
let registered = false;
export function prepareArctic() {
  if (!registered) {
    maplibregl.addProjection({
      name: "EPSG:3413", definition: ARCTIC_CRS,
      projection: proj4("EPSG:4326", ARCTIC_CRS),
      tileMatrixSet: {origin: [-16777216, 16777216], extentAtZoom0: 33554432},
    });
    registered = true;
  }
  // The projection handler is compiled into this worker: no script import or eval.
  maplibregl.setWorkerUrl(workerUrl);
}

export function arcticStyle(): maplibregl.StyleSpecification {
  return {
    version: 8,
    projection: {type: "EPSG:3413"},
    glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
    sources: {
      countries: {type: "geojson", data: "/maps/countries.geojson", attribution: '<a href="https://www.naturalearthdata.com/">Natural Earth</a>'},
      labels: {type: "geojson", data: "/maps/country-labels.geojson"},
    },
    layers: [
      {id: "background", type: "background", paint: {"background-color": "#14242a"}},
      {id: "land", type: "fill", source: "countries", paint: {"fill-color": "#263b43"}},
      {id: "borders", type: "line", source: "countries", paint: {"line-color": "#61777e", "line-width": 0.6}},
      {id: "country-labels", type: "symbol", source: "labels", layout: {"text-field": ["get", "name"], "text-font": ["Noto Sans Regular"], "text-size": 11}, paint: {"text-color": "#a4b7bc", "text-halo-color": "#14242a", "text-halo-width": 1}},
    ],
  };
}
