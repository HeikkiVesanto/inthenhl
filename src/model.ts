export type Position = "C" | "L" | "R" | "D" | "G";
export interface PlayerStats {
  season: number;
  gamesPlayed: number | null;
  goals: number | null;
  assists: number | null;
  points: number | null;
  wins?: number | null; losses?: number | null; otLosses?: number | null;
  gamesStarted?: number | null; shutouts?: number | null; savePct?: number | null;
  goalsAgainstAverage?: number | null; saves?: number | null; shotsAgainst?: number | null;
  shots?: number | null; shootingPct?: number | null; plusMinus?: number | null;
  penaltyMinutes?: number | null; pointsPerGame?: number | null; timeOnIcePerGame?: number | null;
  ppGoals?: number | null; ppPoints?: number | null; faceoffWinPct?: number | null;
}
export interface CareerClub { name: string; firstSeason: number; lastSeason: number; league?: string; }
export interface JourneyRecord {
  id: string; name: string; league: string; firstSeason: number; lastSeason: number;
  seasons: number[]; orderUncertain: boolean;
  gamesPlayed: number | null; goals: number | null; assists: number | null; points: number | null;
  wins: number | null; shutouts: number | null; savePct: number | null; goalsAgainstAverage: number | null;
}
export interface PlayerCareer {
  nhlSeasons: number;
  firstNhlSeason: number | null;
  totals: {gamesPlayed: number | null; goals: number | null; assists: number | null; points: number | null; wins: number | null; shutouts: number | null; savePct: number | null; goalsAgainstAverage: number | null} | null;
  nhlTeams: CareerClub[];
  otherClubs: CareerClub[];
  journey?: JourneyRecord[];
}
export interface Player {
  id: number;
  name: string;
  position: Position;
  number: number | null;
  nationality: string;
  nationalityBasis: "verified" | "nhl-nationality" | "birth-country";
  birthCity: string;
  birthCountry: string;
  birthStateProvince: string;
  birthplace: [number, number] | null;
  team: string;
  league: "NHL" | "AHL";
  nhlAffiliate: string | null;
  stats?: PlayerStats | null;
  profile?: {headshot: string | null; heightCm: number | null; weightKg: number | null; birthDate?: string | null; shootsCatches?: "L" | "R" | null; draft?: {year: number | null; round: number | null; overallPick: number | null; teamAbbrev?: string | null} | null} | null;
  career?: PlayerCareer | null;
  rosterStatus: string;
  rosterSource: string;
  lastSeen: string;
  sourceUrl: string;
}
export interface Team {
  id: string;
  name: string;
  city: string;
  arena: string;
  coordinates: [number, number];
  color: string;
}
export interface Country {
  code: string;
  name: string;
  label: string;
  slug: string;
  aliases: string[];
}
export interface Dataset {
  archivedPlayers?: Player[];
  schemaVersion: number;
  updatedAt: string;
  season: number;
  players: Player[];
  teams: Team[];
  countries: Country[];
  quality: {
    unmappedBirthplaces: number;
    unverifiedNationalities: number;
    retainedPlayers: number;
    warnings: string[];
  };
}
export interface Filters {
  country: string;
  search: string;
  position: string;
  team: string;
  mode: "arenas" | "birthplaces" | "connections";
}
export function countryFromHost(host: string, countries: Country[]): string {
  const first = host.toLowerCase().split(".")[0];
  return (
    countries.find((c) =>
      [c.slug, ...c.aliases].some((a) => a.toLowerCase() === first),
    )?.code ??
    (["finns", "finnish", "suomalaiset", "suomi"].includes(first)
      ? "FIN"
      : "all")
  );
}
export function initialFilters(
  countries: Country[],
  host: string,
  query: string,
): Filters {
  const q = new URLSearchParams(query);
  const mode = q.get("view");
  const hostCountry = countryFromHost(host, countries);
  return {
    country: hostCountry !== "all" ? hostCountry : q.get("country") ?? "all",
    search: q.get("q") ?? "",
    position: q.get("position") ?? "all",
    team: q.get("team") ?? "all",
    mode: mode === "birthplaces" || mode === "arenas" ? mode : "connections",
  };
}
export function filterPlayers(
  players: Player[],
  filters: Filters,
  teams: Team[],
): Player[] {
  const term = filters.search.trim().toLocaleLowerCase();
  return players.filter(
    (p) =>
      p.league === "NHL" &&
      p.nationality !== "CAN" &&
      p.nationality !== "USA" &&
      (filters.country === "all" || p.nationality === filters.country) &&
      (filters.position === "all" || p.position === filters.position) &&
      (filters.team === "all" || p.team === filters.team) &&
      (!term ||
        [
          p.name,
          p.team,
          teams.find((t) => t.id === p.team)?.name,
          p.birthCity,
          p.birthStateProvince,
          p.birthCountry,
        ].some((v) => v?.toLocaleLowerCase().includes(term))),
  );
}
export function queryFor(filters: Filters): string {
  const q = new URLSearchParams();
  q.set("country", filters.country);
  if (filters.search) q.set("q", filters.search);
  if (filters.position !== "all") q.set("position", filters.position);
  if (filters.team !== "all") q.set("team", filters.team);
  if (filters.mode !== "connections") q.set("view", filters.mode);
  return q.toString();
}

export function birthplaceKey(player: Player): string {
  if (!player.birthCity.trim()) return "";
  return [player.birthCountry, player.birthStateProvince, player.birthCity]
    .map(value => value.normalize("NFKC").trim().toLocaleLowerCase()).join("|");
}

export function selectRosterGroup(players: Player[], city: string, team: string) {
  const highlighted = new Set(players.filter(player =>
    city ? birthplaceKey(player) === city : team !== "all" && player.team === team,
  ).map(player => player.id));
  const roster = [...players].sort((a, b) =>
    Number(highlighted.has(b.id)) - Number(highlighted.has(a.id)) || a.name.localeCompare(b.name),
  );
  return { highlighted, roster };
}

export function activePlayerIds(selected: number | null, group: Set<number>): Set<number> {
  return selected === null ? group : new Set([selected]);
}

export function filterCounts(players: Player[], filters: Filters, teams: Team[]) {
  const count = (field: "country" | "team" | "position", key: "nationality" | "team" | "position") => {
    const matching = filterPlayers(players, { ...filters, [field]: "all" }, teams);
    const values: Record<string, number> = { all: matching.length };
    for (const player of matching) values[player[key]] = (values[player[key]] || 0) + 1;
    return values;
  };
  return { country: count("country", "nationality"), team: count("team", "team"), position: count("position", "position") };
}
