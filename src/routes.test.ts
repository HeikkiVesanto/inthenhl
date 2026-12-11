import {describe, it, expect} from "vitest";
import {connectionPath, greatCircle} from "./routes";
describe("near-polar Russian connections", () => {
  const from: [number, number] = [87.109, 53.755];
  const to: [number, number] = [-93.101, 44.944];
  it("keeps flat-map curves finite and below the Mercator polar stretch", () => {
    const path = connectionPath(from, to).flat();
    expect(Math.max(...greatCircle(from, to).flat().map(p=>p[1]))).toBeGreaterThan(85);
    expect(path.every(p=>p.every(Number.isFinite) && Math.abs(p[1]) < 80)).toBe(true);
    expect(path[0][0]).toBeCloseTo(from[0], 10); expect(path.at(-1)![0]).toBeCloseTo(to[0], 10);
    for(let i=1;i<path.length;i++) expect(Math.abs(path[i][0]-path[i-1][0])).toBeLessThan(5);
  });
  it("preserves great circles on the Arctic projection", () => {
    expect(connectionPath(from,to,"arctic")).toEqual(greatCircle(from,to));
  });
  it("keeps ordinary Atlantic connections unchanged", () => {
    expect(connectionPath([25,60],[-74,41])).toEqual(greatCircle([25,60],[-74,41]));
  });
});
