import {useMemo, useState} from "react";
import type {Dataset, Player} from "./model";
import {seasonLabel} from "./profile";
import "./tables.css";

type SortKey = "name" | "nationality" | "team" | "position" | "gamesPlayed" | "goals" | "assists" | "points" | "wins" | "savePct" | "goalsAgainstAverage" | "lastSeen" | "season";
type Column = {key: SortKey; label: string; title?: string};
const identity: Column[] = [{key: "name", label: "Player"}, {key: "nationality", label: "Nationality"}, {key: "team", label: "Team"}, {key: "position", label: "Pos", title: "Position"}];
const skaterStats: Column[] = [{key: "gamesPlayed", label: "GP", title: "Games played"}, {key: "goals", label: "G", title: "Goals"}, {key: "assists", label: "A", title: "Assists"}, {key: "points", label: "PTS", title: "Points"}];
const goalieStats: Column[] = [{key: "gamesPlayed", label: "GP", title: "Games played"}, {key: "wins", label: "W", title: "Wins"}, {key: "savePct", label: "SV%", title: "Save percentage"}, {key: "goalsAgainstAverage", label: "GAA", title: "Goals-against average"}];
const statKeys = new Set<SortKey>(["gamesPlayed", "goals", "assists", "points", "wins", "savePct", "goalsAgainstAverage"]);
function value(player: Player, key: SortKey): string | number | null {
  if (key === "season") return player.stats?.season ?? null;
  if (statKeys.has(key)) return player.stats?.[key as keyof NonNullable<Player["stats"]>] ?? null;
  return player[key as "name" | "nationality" | "team" | "position" | "lastSeen"] || null;
}
function display(player: Player, key: SortKey, data: Dataset): string | number {
  const v = value(player, key);
  if (v == null) return "—";
  if (key === "nationality") return data.countries.find(c => c.code === v)?.name ?? v;
  if (key === "team") return data.teams.find(t => t.id === v)?.name ?? v;
  if (key === "savePct" && typeof v === "number") return v.toFixed(3);
  if (key === "goalsAgainstAverage" && typeof v === "number") return v.toFixed(2);
  if (key === "season") return seasonLabel(Number(v));
  if (key === "lastSeen") return String(v).slice(0, 10);
  return v;
}
function PlayerTable({players, goalie, archived, data}: {players: Player[]; goalie: boolean; archived: boolean; data: Dataset}) {
  const [sort, setSort] = useState<{key: SortKey; direction: "ascending" | "descending"}>({key: archived ? "lastSeen" : goalie ? "wins" : "points", direction: "descending"});
  const columns = [...identity, ...(goalie ? goalieStats : skaterStats), ...(archived ? [{key: "lastSeen" as const, label: "Last seen"}, {key: "season" as const, label: "Season"}] : [])];
  const sorted = useMemo(() => [...players].sort((a, b) => {
    const av = value(a, sort.key), bv = value(b, sort.key);
    if (av == null) return bv == null ? a.name.localeCompare(b.name) : 1;
    if (bv == null) return -1;
    const comparison = typeof av === "number" && typeof bv === "number" ? av - bv : String(display(a, sort.key, data)).localeCompare(String(display(b, sort.key, data)));
    return comparison * (sort.direction === "ascending" ? 1 : -1) || a.name.localeCompare(b.name);
  }), [players, sort, data]);
  function changeSort(key: SortKey) {
    setSort(current => ({key, direction: current.key === key ? (current.direction === "ascending" ? "descending" : "ascending") : (statKeys.has(key) || key === "lastSeen" ? "descending" : "ascending")}));
  }
  return <section className="table-group" aria-label={goalie ? "Goalies" : "Skaters"}>
    <h2>{goalie ? "Goalies" : "Skaters"} <span>{players.length}</span></h2>
    {players.length ? <div className="table-scroll" tabIndex={0} role="region" aria-label={`${goalie ? "Goalies" : "Skaters"} table, scroll horizontally for more columns`}><table>
      <thead><tr>{columns.map(column => <th key={column.key} scope="col" aria-sort={sort.key === column.key ? sort.direction : undefined}><button type="button" title={column.title} onClick={() => changeSort(column.key)}>{column.label} <span aria-hidden="true">{sort.key === column.key ? (sort.direction === "ascending" ? "↑" : "↓") : "↕"}</span></button></th>)}</tr></thead>
      <tbody>{sorted.map(player => <tr key={player.id}>{columns.map(column => <td key={column.key}>{column.key === "name" ? <a href={`/journey/?player=${player.id}`} target="_blank" rel="noopener">{player.name}</a> : display(player, column.key, data)}</td>)}</tr>)}</tbody>
    </table></div> : <p className="table-empty">No {goalie ? "goalies" : "skaters"} match the selected nationalities.</p>}
  </section>;
}
export default function PlayerTables({data, archived, initialCountry}: {data: Dataset; archived: boolean; initialCountry: string}) {
  const [selected, setSelected] = useState<string[]>((archived ? data.archivedPlayers : data.players)?.some(p => p.nationality === initialCountry) ? [initialCountry] : []);
  const source = archived ? (data.archivedPlayers ?? []) : data.players;
  const players = useMemo(() => source.filter(p => p.league === "NHL" && p.nationality !== "CAN" && p.nationality !== "USA"), [source]);
  const countries = useMemo(() => {
    const counts = new Map<string, number>();
    players.forEach(p => counts.set(p.nationality, (counts.get(p.nationality) ?? 0) + 1));
    return [...counts].map(([code, count]) => ({code, count, name: data.countries.find(c => c.code === code)?.name ?? code})).sort((a, b) => a.name.localeCompare(b.name));
  }, [players, data.countries]);
  const filtered = selected.length ? players.filter(p => selected.includes(p.nationality)) : players;
  return <div className="player-tables">
    <div className="tables-heading"><div><p className="tables-kicker">IN THE NHL / {archived ? "ARCHIVE" : "PLAYERS"}</p><h2>{archived ? "No longer active" : "Internationals In The NHL"}</h2><p>{archived ? "Players previously recorded in our NHL roster snapshots. Absence from the current roster does not mean a player has retired." : `International NHL players in the ${seasonLabel(data.season)} season.`}</p></div></div>
    <div className="tables-toolbar"><details className="table-country-filter" onBlur={e => {if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false;}} onKeyDown={e => {if (e.key === "Escape") e.currentTarget.open = false;}}><summary>Nationalities <span>{selected.length ? `${selected.length} selected` : "All"}</span></summary><div className="country-options"><button type="button" onClick={() => setSelected([])}>Show all nationalities</button>{countries.map(country => <label key={country.code}><input type="checkbox" checked={selected.includes(country.code)} onChange={() => setSelected(current => current.includes(country.code) ? current.filter(code => code !== country.code) : [...current, country.code])} /> <span>{country.name}</span> <small>{country.count}</small></label>)}</div></details><p aria-live="polite">{filtered.length} {filtered.length === 1 ? "player" : "players"}</p></div>
    <p className="tables-note">{archived ? "Last seen is the date the player was last recorded in a roster snapshot. Statistics shown are from the saved snapshot." : "Statistics are NHL regular-season totals. A dash means data is unavailable."}</p>
    <PlayerTable players={filtered.filter(p => p.position !== "G")} goalie={false} archived={archived} data={data}/><PlayerTable players={filtered.filter(p => p.position === "G")} goalie archived={archived} data={data}/>
  </div>;
}
