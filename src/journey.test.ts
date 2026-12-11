import {expect, it} from "vitest";
import {journeyStep, journeyStops, locateClub, type ClubLocation} from "./journey";
import type {Player, JourneyRecord} from "./model";

const locations: ClubLocation[] = [{names: ["Kärpät"], leagues: ["Liiga"], city: "Oulu", coordinates: [25.47, 65.01], source: "https://example.com/club"}];
const record = (name: string, league: string): JourneyRecord => ({id: name, name, league, firstSeason: 20202021, lastSeason: 20202021, seasons: [20202021], orderUncertain: false, gamesPlayed: 0, goals: 0, assists: 0, points: 0, wins: null, shutouts: null, savePct: null, goalsAgainstAverage: null});

it("only maps a verified club in its named league, preserving unknown gaps", () => {
  expect(locateClub("Karpat", "Liiga", [], locations).city).toBe("Oulu");
  expect(locateClub("Karpat", "liiga", [], locations).city).toBe("Oulu");
  expect(locateClub("Karpat", "Unrelated league", [], locations).coordinates).toBeNull();
  expect(locateClub("Unknown", "Liiga", [], locations).coordinates).toBeNull();
  expect(locateClub("Kärpät", "Liiga", [], [{...locations[0], coordinates: null}]).coordinates).toBeNull();
  const manual = {...locations[0], city: "Manually corrected city", coordinates: [24, 64] as [number, number]};
  expect(locateClub("Karpat", "Liiga", [], [manual, ...locations]).coordinates).toEqual([24, 64]);
  expect(locateClub("Karpat", "Liiga", [], [{...locations[0], source: null, coordinateSource: "https://example.com/city"}]).source).toBe("https://example.com/city");
});

it("starts at birthplace and keeps all recorded stints and zero statistics", () => {
  const player = {birthCity: "Test town", birthplace: [1, 2], career: {journey: [record("Unknown", "Junior"), record("Karpat", "Liiga")]}} as Player;
  const stops = journeyStops(player, [], locations);
  expect(stops.map(s=>s.name)).toEqual(["Test town", "Unknown", "Karpat"]);
  expect(stops[0].coordinates).toEqual([1, 2]);
  expect(stops[1].coordinates).toBeNull();
  expect(stops[2].gamesPlayed).toBe(0);
  expect(journeyStops({...player, birthplace: null}, [], locations)[0].coordinates).toBeNull();
});

it("clamps shared journey steps and rejects invalid values", () => {
  expect(journeyStep("999", 3)).toBe(2);
  expect(journeyStep("-1", 3)).toBe(0);
  expect(journeyStep("1.5", 3)).toBe(0);
  expect(journeyStep("oops", 3)).toBe(0);
  expect(journeyStep(null, 3)).toBe(0);
});

it("orders even older cached journeys by end season with AHL before NHL ties", () => {
  const colorado = {...record("Colorado", "NHL"), firstSeason: 20152016, lastSeason: 20242025};
  const sanAntonio = {...record("San Antonio", "AHL"), firstSeason: 20152016, lastSeason: 20152016};
  const laterNhl = {...record("NHL", "NHL"), firstSeason: 20162017, lastSeason: 20162017};
  const rampage = {...record("San Antonio Rampage", "AHL"), firstSeason: 20162017, lastSeason: 20162017};
  const recorded = [colorado, laterNhl, sanAntonio, rampage];
  const player = {birthCity: "Home", birthplace: [1, 2], career: {journey: recorded}} as Player;
  expect(journeyStops(player, [], []).map(s => s.name)).toEqual(["Home", "San Antonio", "San Antonio Rampage", "NHL", "Colorado"]);
  expect(recorded[0]).toBe(colorado);
});
