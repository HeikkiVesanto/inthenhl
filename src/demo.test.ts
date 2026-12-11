import {it, expect} from "vitest";
import proj4 from "proj4";
import {isDemoPath, demoProjection} from "./demo";
import {ARCTIC_CRS} from "./arctic-demo";
it("only enables the projection controls on the demo route", () => {
  for(const path of ["/demo", "/demo/", "/demo/index.html"]) expect(isDemoPath(path)).toBe(true);
  for(const path of ["/", "/about/", "/demonstration", "/demo-other"]) expect(isDemoPath(path)).toBe(false);
  expect(demoProjection("")).toBe("arctic");
  expect(demoProjection("?projection=mercator")).toBe("mercator");
});
it("projects NHL teams and homes consistently in the Arctic CRS", () => {
  const converter = proj4("EPSG:4326", ARCTIC_CRS);
  expect(Math.hypot(...converter.forward([0,90]))).toBeLessThan(0.001);
  for(const point of [[-80,26],[-123,49],[25,60],[135,48]]) {
    const projected = converter.forward(point);
    expect(projected.every(Number.isFinite)).toBe(true);
    const restored = converter.inverse(projected);
    expect(restored[0]).toBeCloseTo(point[0],5);
    expect(restored[1]).toBeCloseTo(point[1],5);
  }
});
