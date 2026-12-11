import type {Player, Team, JourneyRecord} from "./model";
import registryData from "../data/club_locations.json";

export interface ClubLocation {
  names: string[]; leagues: string[]; city: string | null; coordinates: [number, number] | null; source: string | null;
  coordinateSource?: string | null;
}
export interface JourneyStop extends Omit<JourneyRecord, "firstSeason" | "lastSeason"> {
  firstSeason?: number; lastSeason?: number;
  coordinates: [number, number] | null; city: string | null; source: string | null;
  precision: "birthplace" | "city" | "previous-club" | null;
  fallbackFrom?: string;
}
export const clubLocations = registryData.locations as ClubLocation[];
const locationSource = (entry: ClubLocation) => entry.source?.trim() ? entry.source : entry.coordinateSource;
export function clubKey(name: string): string {
  return name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
}
export function locateClub(name: string, league: string, teams: Team[], locations = clubLocations): Pick<JourneyStop, "coordinates" | "city" | "source" | "precision"> {
  const key = clubKey(name);
  const location = locations.find(entry => entry.coordinates && entry.city && locationSource(entry)?.startsWith("https://") && entry.leagues.some(alias => clubKey(alias) === clubKey(league)) && entry.names.some(alias => clubKey(alias) === key));
  if (location) return {coordinates: location.coordinates, city: location.city, source: locationSource(location) || null, precision: "city"};
  if (clubKey(league) === "nhl") {
    const team = teams.find(t => clubKey(t.name) === key || (t.id === "MTL" && key === "montralcanadiens"));
    if (team) return {coordinates: team.coordinates, city: team.city, source: "https://www.nhl.com/info/teams", precision: "city"};
  }
  return {coordinates: null, city: null, source: null, precision: null};
}
export function journeyStops(player: Player, teams: Team[], locations = clubLocations): JourneyStop[] {
  const rank = (league: string) => league === "AHL" ? 0 : league === "NHL" ? 2 : 1;
  const recorded = player.career?.journey || [];
  // Keep the continuing club last among stints ending in the same season,
  // including when it appears under a different league the following year.
  const continues = (stop: JourneyRecord) => Number(recorded.some(next => clubKey(next.name) === clubKey(stop.name) && next.seasons.includes(stop.lastSeason + 10001)));
  const clubs = [...recorded].sort((a, b) => a.lastSeason - b.lastSeason || continues(a) - continues(b) || rank(a.league) - rank(b.league) || a.firstSeason - b.firstSeason);
  const stops: JourneyStop[] = [{
    id: "birthplace", name: player.birthCity || "Birthplace unavailable", league: "Birthplace",
    coordinates: player.birthplace, city: player.birthCity || null, source: null, precision: player.birthplace ? "birthplace" : null,
    seasons: [], orderUncertain: false,
    gamesPlayed: null, goals: null, assists: null, points: null, wins: null, shutouts: null, savePct: null, goalsAgainstAverage: null,
  }, ...clubs.map(stop => ({...stop, ...locateClub(stop.name, stop.league, teams, locations)}))];
  let lastClub: JourneyStop | undefined;
  for (const stop of stops.slice(1)) {
    if (stop.coordinates) lastClub = stop;
    else if (lastClub) {
      stop.coordinates = [...lastClub.coordinates!] as [number, number];
      stop.city = lastClub.city;
      stop.precision = "previous-club";
      stop.fallbackFrom = lastClub.name;
      // The previous club's source does not verify this club's location.
      stop.source = null;
    }
  }
  return stops;
}

export function journeyStep(value: string | null, count: number): number {
  const step = Number(value);
  return Number.isInteger(step) && step >= 0 ? Math.min(step, Math.max(0, count - 1)) : 0;
}
