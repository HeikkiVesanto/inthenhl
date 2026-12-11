export type DemoProjection = "mercator" | "arctic";
export function isDemoPath(path: string) { return ["/demo", "/demo/", "/demo/index.html"].includes(path); }
export function demoProjection(query: string): DemoProjection {
  return new URLSearchParams(query).get("projection") === "mercator" ? "mercator" : "arctic";
}
