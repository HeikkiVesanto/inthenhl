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
    </table></div> : <p className="table-empty">No {goalie ? "goalies" : "skaters"} match the selected filters.</p>}
  </section>;
}
const fields = ["nationality", "team", "position"] as const;
type Field = typeof fields[number];
type Selections = Record<Field, string[]>;
const labels = {nationality: "Nationalities", team: "Teams", position: "Positions"};
const positions = {C: "Center", L: "Left wing", R: "Right wing", D: "Defense", G: "Goalie"};
const emptyFilters: Selections = {nationality: [], team: [], position: []};

export default function PlayerTables({data, archived, initialCountry}: {data: Dataset; archived: boolean; initialCountry: string}) {
  const source = archived ? (data.archivedPlayers ?? []) : data.players;
  const players = useMemo(() => source.filter(p => p.league === "NHL" && p.nationality !== "CAN" && p.nationality !== "USA"), [source]);
  const [selected, setSelected] = useState<Selections>(() => ({
    ...emptyFilters, nationality: players.some(p => p.nationality === initialCountry) ? [initialCountry] : [],
  }));
  function matches(player: Player, skip?: Field) {
    return fields.every(field => field === skip || !selected[field].length || selected[field].includes(player[field]));
  }
  const filtered = players.filter(p => matches(p));
  function options(field: Field) {
    // Count matches against the other filters so adding another option remains possible.
    const counts = new Map<string, number>();
    for (const player of players) {
      const code = player[field];
      counts.set(code, (counts.get(code) ?? 0) + Number(matches(player, field)));
    }
    return [...counts].map(([code, count]) => {
      const name = field === "nationality" ? data.countries.find(c => c.code === code)?.name
        : field === "team" ? data.teams.find(t => t.id === code)?.name : positions[code as Player["position"]];
      return {code, count, name: name ?? code};
    }).sort((a, b) => a.name.localeCompare(b.name));
  }
  function toggle(field: Field, code: string) {
    setSelected(current => {
      const values = current[field];
      return {...current, [field]: values.includes(code) ? values.filter(v => v !== code) : [...values, code]};
    });
  }
  return <div className="player-tables">
    <div className="tables-heading"><div><p className="tables-kicker">IN THE NHL / {archived ? "ARCHIVE" : "PLAYERS"}</p><h2>{archived ? "No longer active" : "Internationals In The NHL"}</h2><p>{archived ? "Players previously recorded in our NHL roster snapshots. Absence from the current roster does not mean a player has retired." : `International NHL players in the ${seasonLabel(data.season)} season.`}</p></div></div>
    <div className="tables-toolbar">
      {fields.map(field => <details key={field} className="table-filter" name="stats-filter"
        onBlur={e => {if (window.matchMedia("(min-width: 901px)").matches && !e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false;}}
        onKeyDown={e => {if (e.key === "Escape") {e.currentTarget.open = false; e.currentTarget.querySelector("summary")?.focus();}}}>
        <summary>{labels[field]} <span>{selected[field].length ? `${selected[field].length} selected` : "All"}</span></summary>
        <div className="table-options">
          <button type="button" onClick={() => setSelected(current => ({...current, [field]: []}))}>Show all {labels[field].toLowerCase()}</button>
          {options(field).map(({code, name, count}) => <label key={code}>
            <input type="checkbox" checked={selected[field].includes(code)} onChange={() => toggle(field, code)} />
            <span>{name}</span><small>{count}</small>
          </label>)}
        </div>
      </details>)}
      <button type="button" className="reset-stats" disabled={!fields.some(field => selected[field].length)}
        onClick={e => {
          setSelected(emptyFilters);
          e.currentTarget.closest(".tables-toolbar")?.querySelectorAll("details").forEach(menu => menu.open = false);
        }}>Reset</button>
      <p aria-live="polite">{filtered.length} {filtered.length === 1 ? "player" : "players"}</p>
    </div>
    <p className="tables-note">{archived ? "Last seen is the date the player was last recorded in a roster snapshot. Statistics shown are from the saved snapshot." : "Statistics are NHL regular-season totals. A dash means data is unavailable."}</p>
    <PlayerTable players={filtered.filter(p => p.position !== "G")} goalie={false} archived={archived} data={data}/><PlayerTable players={filtered.filter(p => p.position === "G")} goalie archived={archived} data={data}/>
  </div>;
}
