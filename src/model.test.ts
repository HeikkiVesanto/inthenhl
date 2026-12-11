import { describe, it, expect } from "vitest";
import {
  countryFromHost,
  birthplaceKey,
  selectRosterGroup,
  activePlayerIds,
  filterPlayers,
  filterCounts,
  initialFilters,
  queryFor,
  type Player,
  type Country,
} from "./model";
const countries: Country[] = [
  {
    code: "FIN",
    name: "Finland",
    label: "Finns",
    slug: "finns",
    aliases: ["finland"],
  },
  { code: "SWE", name: "Sweden", label: "Swedes", slug: "swedes", aliases: [] },
];
const player = (overrides: Partial<Player> = {}): Player => ({
  id: 1,
  name: "Test Player",
  position: "C",
  number: 9,
  nationality: "FIN",
  nationalityBasis: "verified",
  birthCity: "Helsinki",
  birthCountry: "FIN",
  birthStateProvince: "",
  birthplace: [25, 60],
  team: "ABC",
  league: "NHL",
  nhlAffiliate: null,
  rosterStatus: "ACTIVE",
  rosterSource: "current-roster",
  lastSeen: "",
  sourceUrl: "",
  ...overrides,
});
describe("host and filters", () => {
  it("resolves aliases and defaults the root to all", () => {
    expect(countryFromHost("finland.example.com", countries)).toBe("FIN");
    expect(countryFromHost("example.com", countries)).toBe("all");
    expect(countryFromHost("suomalaiset.example.com", countries)).toBe("FIN");
  });
  it("uses the subsite nationality while preserving other URL filters", () => {
    const f = initialFilters(
      countries,
      "finns.example.com",
      "?country=SWE&q=ice&view=connections",
    );
    expect(f.country).toBe("FIN");
    expect(initialFilters(countries, "Swedes.InTheNHL.com", "?country=all").country).toBe("SWE");
    expect(initialFilters(countries, "inthenhl.com", "?country=SWE").country).toBe("SWE");
    expect(initialFilters(countries, "inthenhl.com", queryFor(f)).mode).toBe("connections");
    expect(queryFor({ ...f, country: "all" })).toContain("country=all");
  });
  it("combines search, country and position and excludes domestic and AHL players", () => {
    const f = initialFilters(
      countries,
      "example.com",
      "?country=FIN&q=helsinki&position=C",
    );
    expect(
      filterPlayers(
        [
          player(),
          player({ id: 2, nationality: "USA" }),
          player({ id: 3, league: "AHL" }),
          player({ id: 4, position: "D" }),
        ],
        f,
        [],
      ).map((p) => p.id),
    ).toEqual([1]);
  });
});

describe("map group selection", () => {
  it("replaces group highlights with the individually selected player", () => {
    const group = new Set([1, 2, 3]);
    expect([...activePlayerIds(2, group)]).toEqual([2]);
    expect([...activePlayerIds(4, group)]).toEqual([4]);
    expect(activePlayerIds(null, group)).toBe(group);
    expect([...group]).toEqual([1, 2, 3]);
  });
  const players = [player({id: 1, name: "Zed"}), player({id: 2, name: "Bea", team: "XYZ"}), player({id: 3, name: "Amy", birthCity: "Turku"}), player({id: 4, name: "Cam", birthCountry: "USA"})];
  it("highlights everyone from a city across teams and puts them first", () => {
    const group = selectRosterGroup(players, birthplaceKey(players[0]), "all");
    expect([...group.highlighted]).toEqual([1, 2]);
    expect(group.roster.map(p => p.id)).toEqual([2, 1, 3, 4]);
    expect(players.map(p => p.id)).toEqual([1, 2, 3, 4]);
  });
  it("highlights all matching team members", () => {
    expect([...selectRosterGroup(players, "", "ABC").highlighted]).toEqual([1, 3, 4]);
    expect(selectRosterGroup(players, "", "all").highlighted.size).toBe(0);
  });
  it("distinguishes cities with the same name in different countries or regions", () => {
    expect(birthplaceKey(players[0])).not.toBe(birthplaceKey(players[3]));
    expect(birthplaceKey(players[0])).not.toBe(birthplaceKey(player({birthStateProvince: "Other"})));
    expect(birthplaceKey(player({birthCity: " HELSINKI "}))).toBe(birthplaceKey(players[0]));
  });
});

describe("live dropdown counts", () => {
  const players = [player(), player({id: 2, nationality: "SWE", position: "G"}), player({id: 3, team: "XYZ", position: "G"}), player({id: 4, nationality: "USA"}), player({id: 5, league: "AHL"})];
  it("ignores only each dropdown's own filter", () => {
    const filters = initialFilters(countries, "inthenhl.com", "?country=FIN&team=ABC&position=G");
    const counts = filterCounts(players, filters, []);
    expect(counts.country).toEqual({all: 1, SWE: 1});
    expect(counts.team).toEqual({all: 1, XYZ: 1});
    expect(counts.position).toEqual({all: 1, C: 1});
  });
  it("updates for search and excludes domestic and AHL players", () => {
    const filters = initialFilters(countries, "inthenhl.com", "?q=Helsinki");
    expect(filterCounts(players, filters, []).country).toEqual({all: 3, FIN: 2, SWE: 1});
    expect(filterCounts(players, {...filters, search: "no match"}, []).team).toEqual({all: 0});
  });
});

it("defaults to connections and preserves explicit map views in shared links", () => {
  const defaults = initialFilters(countries, "inthenhl.com", "");
  expect(defaults.mode).toBe("connections");
  for (const mode of ["arenas", "birthplaces", "connections"] as const) {
    expect(initialFilters(countries, "finns.inthenhl.com", queryFor({...defaults, mode})).mode).toBe(mode);
  }
});
