// @ts-expect-error MapLibre worker bundle has no standalone type declaration.
import MapLibreWorker from "maplibre-gl/dist/maplibre-gl-worker.mjs";
import proj4 from "proj4";
import type { CRS } from "maplibre-gl";
const scope = self as unknown as {worker?: unknown; setProjectionHandler: (handler: (definition: string) => CRS["projection"]) => void};
if (!scope.worker) scope.worker = new MapLibreWorker(self);
scope.setProjectionHandler(definition => proj4(definition));
