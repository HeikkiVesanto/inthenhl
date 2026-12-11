export interface LabelPoint { index: number; x: number; y: number }

// Work in screen pixels so nearby cities separate at every zoom level too.
export function journeyLabelPositions(points: LabelPoint[], active: number): LabelPoint[] {
  const placed: LabelPoint[] = [];
  const distance = (a: LabelPoint, b: LabelPoint) => Math.hypot(a.x - b.x, a.y - b.y);
  const ordered = [...points].sort((a, b) => Number(b.index === active) - Number(a.index === active) || a.index - b.index);
  for (const point of ordered) {
    const crowded = points.some(other => other.index !== point.index && distance(point, other) < 34);
    let position = point;
    if (crowded || placed.some(other => distance(point, other) < 34)) {
      search: for (let radius = 36; ; radius += 36) {
        const slots = Math.max(6, Math.floor(2 * Math.PI * radius / 36));
        for (let slot = 0; slot < slots; slot++) {
          const angle = -Math.PI / 2 + slot * 2 * Math.PI / slots;
          const candidate = { index: point.index, x: point.x + Math.cos(angle) * radius, y: point.y + Math.sin(angle) * radius };
          if (placed.every(other => distance(candidate, other) >= 34) && points.every(other => distance(candidate, other) >= 30)) {
            position = candidate;
            break search;
          }
        }
      }
    }
    placed.push(position);
  }
  return placed;
}
