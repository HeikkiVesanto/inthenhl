export function greatCircle(a: [number, number], b: [number, number]): number[][][] {
  const rad = Math.PI / 180;
  const xyz = ([lon, lat]: [number, number]) => [
    Math.cos(lat * rad) * Math.cos(lon * rad),
    Math.cos(lat * rad) * Math.sin(lon * rad),
    Math.sin(lat * rad),
  ];
  const x = xyz(a),
    y = xyz(b);
  const omega = Math.acos(
    Math.max(-1, Math.min(1, x[0] * y[0] + x[1] * y[1] + x[2] * y[2])),
  );
  const parts: number[][][] = [[]];
  for (let i = 0; i <= 64; i++) {
    const t = i / 64;
    const s = Math.sin(omega);
    const u = s < 1e-8 ? 1 - t : Math.sin((1 - t) * omega) / s;
    const v = s < 1e-8 ? t : Math.sin(t * omega) / s;
    const p = [u * x[0] + v * y[0], u * x[1] + v * y[1], u * x[2] + v * y[2]];
    const point = [
      Math.atan2(p[1], p[0]) / rad,
      Math.atan2(p[2], Math.hypot(p[0], p[1])) / rad,
    ];
    const current = parts[parts.length - 1];
    if (
      current.length &&
      Math.abs(point[0] - current[current.length - 1][0]) > 180
    ) {
      const prev = current[current.length - 1];
      const adjusted = point[0] + (point[0] < prev[0] ? 360 : -360);
      const edge = prev[0] > 0 ? 180 : -180;
      const lat =
        prev[1] +
        ((point[1] - prev[1]) * (edge - prev[0])) / (adjusted - prev[0]);
      current.push([edge, lat]);
      parts.push([[-edge, lat]]);
    }
    parts[parts.length - 1].push(point);
  }
  return parts;
}

/** Keep near-polar or dateline-crossing links readable in the flat Atlantic view. */
export function connectionPath(a: [number, number], b: [number, number], projection: "mercator" | "arctic" = "mercator"): number[][][] {
  const geodesic = greatCircle(a, b);
  if (projection === "arctic" || (geodesic.length === 1 && geodesic[0].every(p => Math.abs(p[1]) < 80))) return geodesic;
  const rad = Math.PI / 180;
  const y = (lat: number) => Math.log(Math.tan(Math.PI / 4 + lat * rad / 2));
  const from = y(a[1]), to = y(b[1]);
  const control = Math.min(y(78), Math.max(from, to) + Math.abs(a[0] - b[0]) * rad * 0.25);
  const line = Array.from({length: 65}, (_, i) => {
    const t = i / 64;
    const north = (1-t)**2*from + 2*(1-t)*t*control + t*t*to;
    return [a[0] + (b[0]-a[0])*t, (2*Math.atan(Math.exp(north))-Math.PI/2)/rad];
  });
  return [line];
}
