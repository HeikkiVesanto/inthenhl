import type {Player, Team, JourneyRecord} from "./model";
import registryData from "../data/club_locations.json";

export interface ClubLocation {
  names: string[]; leagues: string[]; city: string | null; coordinates: [number, number] | null; source: string | null;
}
export interface JourneyStop extends Omit<JourneyRecord, "firstSeason" | "lastSeason"> {
  firstSeason?: number; lastSeason?: number;
  coordinates: [number, number] | null; city: string | null; source: string | null;
  precision: "birthplace" | "city" | null;
}
export const clubLocations = registryData.locations as ClubLocation[];
export function clubKey(name: string): string {
  return name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
}
export function locateClub(name: string, league: string, teams: Team[], locations = clubLocations): Pick<JourneyStop, "coordinates" | "city" | "source" | "precision"> {
  const key = clubKey(name);
  const location = locations.find(entry => entry.coordinates && entry.city && entry.source?.startsWith("https://") && entry.leagues.some(alias => clubKey(alias) === clubKey(league)) && entry.names.some(alias => clubKey(alias) === key));
  if (location) return {coordinates: location.coordinates, city: location.city, source: location.source, precision: "city"};
  if (clubKey(league) === "nhl") {
    const team = teams.find(t => clubKey(t.name) === key || (t.id === "MTL" && key === "montralcanadiens"));
    if (team) return {coordinates: team.coordinates, city: team.city, source: "https://www.nhl.com/info/teams", precision: "city"};
  }
  return {coordinates: null, city: null, source: null, precision: null};
}
export function journeyStops(player: Player, teams: Team[], locations = clubLocations): JourneyStop[] {
  return [{
    id: "birthplace", name: player.birthCity || "Birthplace unavailable", league: "Birthplace",
    coordinates: player.birthplace, city: player.birthCity || null, source: null, precision: player.birthplace ? "birthplace" : null,
    seasons: [], orderUncertain: false,
    gamesPlayed: null, goals: null, assists: null, points: null, wins: null, shutouts: null, savePct: null, goalsAgainstAverage: null,
  }, ...(player.career?.journey || []).map(stop => ({...stop, ...locateClub(stop.name, stop.league, teams, locations)}))];
}

export function journeyStep(value: string | null, count: number): number {
  const step = Number(value);
  return Number.isInteger(step) && step >= 0 ? Math.min(step, Math.max(0, count - 1)) : 0;
}
