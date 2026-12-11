import {expect, it} from "vitest";
import {playerAge, iceTime, percentage, seasonRange} from "./profile";

it("calculates age before and on the birthday without relying on weekly refresh", () => {
  expect(playerAge("1996-10-29", new Date("2026-10-28T23:59:59Z"))).toBe(29);
  expect(playerAge("1996-10-29", new Date("2026-10-29T00:00:00Z"))).toBe(30);
  expect(playerAge("2026-02-30")).toBeNull();
  expect(playerAge("2090-01-01")).toBeNull();
  expect(playerAge(null)).toBeNull();
});

it("formats units and missing values without hiding legitimate zeros", () => {
  expect(percentage(0)).toBe("0.0%");
  expect(percentage(0.91327)).toBe("91.3%");
  expect(iceTime(1199.8)).toBe("20:00");
  expect(iceTime(null)).toBe("—");
  expect(seasonRange(20202021, 20202021)).toBe("2020–21");
  expect(seasonRange(20202021, 20262027)).toBe("2020–21 to 2026–27");
});
