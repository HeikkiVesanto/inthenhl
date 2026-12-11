import { describe, expect, it } from "vitest";
import { cameraPoints, playerCameraPoints } from "./camera";

describe("map camera points", () => {
  const points = [
    { kind: "team", coordinates: [-74, 41] },
    { kind: "birthplace", coordinates: [24, 60] },
  ];
  it("frames Finland for Finnish birthplaces even with a selected NHL arena", () => {
    expect(cameraPoints("birthplaces", "FIN", points)).toEqual([
      [19, 59],
      [32, 70.3],
    ]);
  });
  it("excludes arenas from other birthplace views but keeps them for connections", () => {
    expect(cameraPoints("birthplaces", "SWE", points)).toEqual([[24, 60]]);
    expect(cameraPoints("connections", "FIN", points)).toEqual([
      [-74, 41],
      [24, 60],
    ]);
  });
});

it("fits filtered teams and homes without reserving space for absent Russians", () => {
  expect(cameraPoints("connections", "FIN", [
    {kind: "team", coordinates: [-123, 49], empty: true},
    {kind: "team", coordinates: [-80, 26]},
    {kind: "birthplace", coordinates: [24, 60]},
  ])).toEqual([[-80, 26], [24, 60]]);
});

it("keeps eastern Russia to the right in geographic bounds", () => {
  const points = cameraPoints("connections", "RUS", [
    {kind: "team", coordinates: [-123, 49]},
    {kind: "birthplace", coordinates: [135.0971, 48.46]},
  ]);
  expect(points).toEqual([[-123, 49], [135.0971, 48.46]]);
});

it("zooms a roster selection to the current map mode", () => {
  const player = {team: "ABC", birthplace: [25,60]};
  const teams = [{id:"ABC", coordinates:[-74,41]}, {id:"OTHER",coordinates:[100,50]}];
  expect(playerCameraPoints("arenas",player,teams)).toEqual([[-74,41]]);
  expect(playerCameraPoints("birthplaces",player,teams)).toEqual([[25,60]]);
  expect(playerCameraPoints("connections",player,teams,[[[0,70]]])).toEqual([[-74,41],[25,60],[0,70]]);
  expect(playerCameraPoints("birthplaces",{...player,birthplace:null},teams)).toEqual([]);
  expect(playerCameraPoints("arenas",undefined,teams)).toBeNull();
});
