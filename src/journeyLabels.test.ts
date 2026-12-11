import { expect, it } from "vitest";
import { journeyLabelPositions } from "./journeyLabels";

it("keeps isolated labels on their points", () => {
  const points = [{ index: 0, x: 10, y: 20 }, { index: 1, x: 200, y: 100 }];
  expect(journeyLabelPositions(points, 0)).toEqual(points);
});

it("separates past, active and future stops sharing a city or nearby pixels", () => {
  const points = Array.from({ length: 12 }, (_, index) => ({ index, x: index % 2, y: 0 }));
  const labels = journeyLabelPositions(points, 5);
  expect(labels[0].index).toBe(5);
  expect(new Set(labels.map(p => p.index)).size).toBe(points.length);
  labels.forEach(label => {
    points.forEach(point => expect(Math.hypot(label.x - point.x, label.y - point.y)).toBeGreaterThanOrEqual(30));
    labels.filter(other => other !== label).forEach(other => expect(Math.hypot(label.x - other.x, label.y - other.y)).toBeGreaterThanOrEqual(34));
  });
});
