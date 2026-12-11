import type { Filters } from "./model";

export function cameraPoints(
  mode: Filters["mode"],
  country: string,
  points: { kind: string; coordinates: number[]; empty?: boolean }[],
): number[][] {
  if (mode === "birthplaces" && country === "FIN") {
    return [
      [19, 59],
      [32, 70.3],
    ];
  }
  const visible = points.filter(point => point.kind !== "team" || !point.empty);
  const coordinates = visible
    .filter((point) => mode !== "birthplaces" || point.kind === "birthplace")
    .map((point) => point.coordinates);
  return coordinates;
}

export function playerCameraPoints(
  mode: Filters["mode"],
  player: {team: string; birthplace: number[] | null} | undefined,
  teams: {id: string; coordinates: number[]}[],
  route: number[][][] = [],
): number[][] | null {
  if (!player) return null;
  const team = teams.find(t => t.id === player.team);
  if (mode === "arenas") return team ? [team.coordinates] : [];
  if (mode === "birthplaces") return player.birthplace ? [player.birthplace] : [];
  return [...(team ? [team.coordinates] : []), ...(player.birthplace ? [player.birthplace] : []), ...route.flat()];
}
