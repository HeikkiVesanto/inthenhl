import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import HockeyMap from "./Map";
import PlayerDetails from "./PlayerDetails";
import PlayerTables from "./PlayerTables";
import {isDemoPath, siteProjection, type DemoProjection} from "./demo";
const isDemo = isDemoPath(location.pathname);
import {
  filterPlayers,
  filterCounts,
  birthplaceKey,
  selectRosterGroup,
  activePlayerIds,
  initialFilters,
  queryFor,
  type Dataset,
  type Filters,
  type Player,
} from "./model";
import "@fontsource/cal-sans/latin-400.css";
import "@fontsource-variable/inter";
import "./style.css";

import {flagColors} from "./branding";
const views = {map: "Map", stats: "Stats", archive: "No longer active"} as const;
function currentTab() {
  const tab = new URLSearchParams(location.search).get("tab");
  return tab === "stats" || tab === "archive" ? tab : "map";
}
function App() {
  const [tab, setTab] = useState<keyof typeof views>(currentTab);
  const [projection, setProjection] = useState<DemoProjection>(() => siteProjection(location.search, isDemo));
  const [data, setData] = useState<Dataset | null>(null);
  const [error, setError] = useState("");
  const [filters, setFilters] = useState<Filters | null>(null);
  const [citySelection, setCitySelection] = useState("");
  const rosterList = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [menu, setMenu] = useState(false);
  const [mapReset, setMapReset] = useState(0);
  useEffect(() => {
    fetch("/data/dataset.json")
      .then((r) => {
        if (!r.ok) throw Error(`Data request failed (${r.status})`);
        return r.json();
      })
      .then((d: Dataset) => {
        if (d.schemaVersion !== 1 || !Array.isArray(d.players))
          throw Error("This dataset has an unsupported format.");
        setData(d);
        setFilters(
          initialFilters(d.countries, location.hostname, location.search),
        );
        const id = Number(new URLSearchParams(location.search).get("player"));
        setSelected(id > 0 ? id : null);
        setCitySelection(new URLSearchParams(location.search).get("city") || "");
      })
      .catch((e) => setError(e.message));
  }, []);
  useEffect(() => {
    if (filters) {
      const params = new URLSearchParams(queryFor(filters));
      if (tab !== "map") params.set("tab", tab);
      if (isDemo || projection === "arctic") params.set("projection", projection);
      if (citySelection) params.set("city", citySelection);
      if (selected !== null) params.set("player", String(selected));
      history.replaceState(
        null,
        "",
        `${location.pathname}?${params}${location.hash}`,
      );
    }
  }, [filters, selected, citySelection, projection, tab]);
  useEffect(() => {
    if (!data) return;
    const restore = () => {
      setTab(currentTab());
      setProjection(siteProjection(location.search, isDemo));
      setFilters(
        initialFilters(data.countries, location.hostname, location.search),
      );
      const id = Number(new URLSearchParams(location.search).get("player"));
      setSelected(id > 0 ? id : null);
      setCitySelection(new URLSearchParams(location.search).get("city") || "");
    };
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, [data]);
  const players = useMemo(
    () =>
      data && filters
        ? filterPlayers(data.players, filters, data.teams).sort((a, b) =>
            a.name.localeCompare(b.name),
          )
        : [],
    [data, filters],
  );
  const counts = useMemo(() => data && filters ? filterCounts(data.players, filters, data.teams) : null, [data, filters]);
  const group = useMemo(() => selectRosterGroup(players, citySelection, filters?.team || "all"), [players, citySelection, filters?.team]);
  const highlighted = useMemo(() => activePlayerIds(selected, group.highlighted), [selected, group.highlighted]);
  useEffect(() => {
    if (rosterList.current) rosterList.current.scrollTop = 0;
  }, [citySelection, filters?.team]);
  if (error)
    return (
      <main className="state">
        <h1>We couldn’t load the atlas.</h1>
        <p>{error} Please try again later.</p>
        <button onClick={() => location.reload()}>Try again</button>
      </main>
    );
  if (!data || !filters || !counts)
    return (
      <main className="state">
        <p>Loading the hockey atlas…</p>
      </main>
    );
  const set = (patch: Partial<Filters>) => {
    setFilters({ ...filters, ...patch });
    setSelected(null);
    setCitySelection("");
    if (patch.team && rosterList.current) rosterList.current.scrollTop = 0;
  };
  const current = players.find((p) => p.id === selected);
  const selectedCity = citySelection ? players.find(p => birthplaceKey(p) === citySelection) : undefined;
  const filterContext = [
    filters.team !== "all" ? "Team: " + (data.teams.find(t => t.id === filters.team)?.name || filters.team) : "",
    selectedCity ? "Hometown: " + selectedCity.birthCity : "",
  ].filter(Boolean).join(" · ");
  const teams = new Map(data.teams.map((t) => [t.id, t]));
  const country = data.countries.find((c) => c.code === filters.country);
  const representedNationalities = new Set(
    data.players.filter((p) => p.league === "NHL").map((p) => p.nationality),
  );
  const countries = data.countries
    .filter((c) => representedNationalities.has(c.code))
    .sort((a, b) =>
      (a.label || a.name).localeCompare(b.label || b.name),
    );
  const date = new Date(data.updatedAt);
  const dateLabel = Number.isNaN(date.valueOf())
    ? "unknown"
    : date.toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
      });
  const stale =
    Number.isNaN(date.valueOf()) ||
    Date.now() - date.valueOf() > 10 * 24 * 60 * 60 * 1000;
  const season = String(data.season);
  const seasonLabel =
    season.length === 8 ? `${season.slice(0, 4)}–${season.slice(6)}` : season;
  const playerCard = (p: Player) => (
    <button
      className={`player ${highlighted.has(p.id) ? "active" : ""}`}
      aria-pressed={highlighted.has(p.id)}
      key={p.id}
      onClick={() => {setSelected(p.id); setMapReset(value => value + 1);}}
    >
      <span className="player-number">{p.number ?? "—"}</span>
      <span className="player-name">
        {p.name}
        <small>
          {p.birthCity || "Birthplace unavailable"}
          {p.birthCountry ? `, ${p.birthCountry}` : ""}
        </small>
        <span className="player-stats" title="Current-season NHL regular-season totals">
          <span><b>{p.stats?.gamesPlayed ?? "—"}</b> GP</span>
          <span><b>{p.stats?.goals ?? "—"}</b> G</span>
          <span><b>{p.stats?.assists ?? "—"}</b> A</span>
          <span><b>{p.stats?.points ?? "—"}</b> P</span>
        </span>
      </span>
      <span className="player-meta">
        {p.team}
        <small>
          {p.position}
        </small>
      </span>
    </button>
  );
  return (
    <div className="app" style={{ "--country-color": flagColors[filters.country] || "#347b36" } as React.CSSProperties}>
      <header className="header">
        <a className="wordmark" href="/" aria-label={`${country?.label || "Internationals"} In The NHL home`}>
          <h1><span className="country-name">{country?.label || "Internationals"} </span>In The NHL</h1>
        </a>
        <div className="header-right">
          <a className="about-link" href="/about/">About</a>
          <span className="header-season">{seasonLabel} SEASON</span>
          <span className="header-date">
            <span className="header-divider" /> UPDATED{" "}
            {dateLabel.toUpperCase()}
          </span>
        </div>
      </header>
      <main>
        <section className="workspace">
          <nav className="atlas-tabs" aria-label="Player views">
            {(Object.keys(views) as (keyof typeof views)[]).map(view =>
              <button key={view} aria-current={view === tab ? "page" : undefined}
                onClick={() => {
                  if (view === tab) return;
                  history.pushState(null, "", location.href);
                  setTab(view);
                }}>{views[view]}</button>)}
          </nav>
          {isDemo && <p className="demo-notice">Demo · Arctic map preview <a href="/">Back to the main site</a></p>}
          {stale && (
            <div className="stale" role="status">
              Snapshot last changed {dateLabel}; no live refresh timestamp is
              available. Rosters may have changed since then.
            </div>
          )}
          {tab !== "map" ? <PlayerTables key={tab} data={data} archived={tab === "archive"} initialCountry={filters.country} /> : <>
          <div className="toolbar">
            <div className="filter country-filter">
              <label htmlFor="country">NATIONALITY</label>
              <select
                id="country"
                value={filters.country}
                onChange={(e) => set({ country: e.target.value })}
              >
                <option value="all">All international players ({counts.country.all})</option>
                {countries.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label || c.name} ({counts.country[c.code] || 0})
                  </option>
                ))}
              </select>
            </div>
            <div className="filter search-filter">
              <label htmlFor="search">FIND A PLAYER</label>
              <input
                id="search"
                value={filters.search}
                onChange={(e) => set({ search: e.target.value })}
                placeholder="Name, team or birthplace"
              />
            </div>
            <div className="filter">
              <label htmlFor="position">POSITION</label>
              <select
                id="position"
                value={filters.position}
                onChange={(e) => set({ position: e.target.value })}
              >
                <option value="all">All positions ({counts.position.all})</option>
                {[
                  ["C", "Center"],
                  ["L", "Left wing"],
                  ["R", "Right wing"],
                  ["D", "Defense"],
                  ["G", "Goalie"],
                ].map(([v, l]) => (
                  <option key={v} value={v}>
                    {l} ({counts.position[v] || 0})
                  </option>
                ))}
              </select>
            </div>
            <div className="filter">
              <label htmlFor="team">TEAM</label>
              <select
                id="team"
                value={filters.team}
                onChange={(e) => set({ team: e.target.value })}
              >
                <option value="all">All teams ({counts.team.all})</option>
                {data.teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({counts.team[t.id] || 0})
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="atlas">
            <aside className="roster">
              <div className="roster-head">
                <div>
                  <span className="kicker">THE ROSTER / 01</span>
                  <div className="roster-title">
                    <h2 className="country-name">{country?.label || "Internationals"}</h2>
                    {filterContext && <span className="roster-context">{filterContext}</span>}
                  </div>
                </div>
                <span className="count">
                  {String(players.length).padStart(2, "0")}
                </span>
              </div>
              <div className="roster-caption">
                <span>PLAYER / BIRTHPLACE</span>
                <span>TEAM / POS</span>
              </div>
              <div className="player-list" ref={rosterList}>
                {players.length ? (
                  group.roster.map(playerCard)
                ) : (
                  <div className="empty">
                    <strong>No players found.</strong>
                    <p>Try a different search or adjust your filters.</p>
                    <button
                      onClick={() =>
                        set({
                          search: "",
                          position: "all",
                          team: "all",
                          country: "all",
                        })
                      }
                    >
                      Clear filters
                    </button>
                  </div>
                )}
              </div>
              <div className="roster-foot">
                <span>INTERNATIONAL PLAYERS</span>
                <span>↗ SELECT A PLAYER</span>
              </div>
            </aside>
            <div
              className={`map-panel ${filters.country === "RUS" || filters.country === "BLR" ? "has-solidarity-banner" : ""}`}
            >
              <div className="map-top">
                <div>
                  <span className="kicker">EXPLORE THE GAME</span>
                  <h2>
                    {filters.mode === "arenas"
                      ? "Where they play"
                      : filters.mode === "birthplaces"
                        ? "Where they began"
                        : "The journey to the NHL"}
                    <span className="map-heading-dot">.</span>
                  </h2>
                  {(filters.country === "RUS" || filters.country === "BLR") && (
                    <div className="solidarity-banner">
                      <span
                        className="ukraine-flag"
                        role="img"
                        aria-label="Flag of Ukraine"
                      />{" "}
                      <strong>Slava Ukraini!</strong>
                    </div>
                  )}
                </div>
                <div className="map-actions">
                  <div className="modes" aria-label="Map view">
                    {(["arenas", "birthplaces", "connections"] as const).map(
                      (m) => (
                        <button
                          key={m}
                          className={filters.mode === m ? "active" : ""}
                          aria-pressed={filters.mode === m}
                          onClick={() => setFilters({ ...filters, mode: m })}
                        >
                          {m === "connections"
                            ? "Connections"
                            : m === "arenas"
                              ? "Team"
                              : "Birthplaces"}
                        </button>
                      ),
                    )}
                  </div>
                </div>
              </div>
              <HockeyMap
                key={projection}
                projection={projection}
                players={players}
                teams={data.teams}
                mode={filters.mode}
                country={filters.country}
                teamFilter={filters.team}
                selected={selected}
                highlighted={highlighted}
                resetKey={mapReset}
                onCity={(id) => {
                  const player = players.find(p => p.id === id);
                  if (player) {
                    if (rosterList.current) rosterList.current.scrollTop = 0;
                    setCitySelection(birthplaceKey(player));
                    setSelected(null);
                  }
                }}
                onTeam={(id) => set({ team: id })}
              />
                  {(filters.team !== "all" || filters.position !== "all" || filters.search.trim() || selected !== null || citySelection) && (
                  <button
                    className="reset-map"
                    title="Clear roster filters and restore the map view"
                    onClick={() => {
                      set({ team: "all", position: "all", search: "" });
                      setMapReset((value) => value + 1);
                    }}
                  >
                    Reset map
                  </button>
                  )}
                  <label className="projection-control">Projection
                    <select aria-label="Map projection" value={projection} onChange={e => setProjection(e.target.value as DemoProjection)}>
                      <option value="mercator">Standard</option><option value="arctic">Arctic</option>
                    </select>
                  </label>
              {(filters.country === "RUS" || filters.country === "BLR") && (
                <div className="solidarity-banner mobile-solidarity-banner">
                  <span className="ukraine-flag" role="img" aria-label="Flag of Ukraine" />
                  <strong>Slava Ukraini!</strong>
                </div>
              )}
              <div className="map-legend">
                <span>
                  <i className="lime" /> NHL TEAM
                </span>
                {filters.mode !== "birthplaces" && (
                  <span><i className="empty-team" /> NO MATCHING PLAYERS</span>
                )}
                {filters.mode !== "arenas" && (
                  <span>
                    <i /> BIRTHPLACE
                  </span>
                )}
                <span className="map-hint">
                  {filters.mode === "arenas"
                    ? "SELECT A TEAM TO FILTER THE ROSTER"
                    : "SELECT A POINT TO EXPLORE"}
                </span>
              </div>
              {current && <PlayerDetails key={current.id} player={current} team={teams.get(current.team)} onClose={() => setSelected(null)} />}
            </div>
          </div>
          <div className="below">
            <div>
              <span className="kicker">ABOUT THE DATA</span>
              <p>
                Roster information can change. Updated {dateLabel}. Nationality follows
                sourced sporting records or NHL nationality data where
                available; birth country is a labeled fallback.
              </p>
            </div>
            <div>
              <span className="kicker">DATA QUALITY</span>
              <p>
                {data.quality.unmappedBirthplaces} birthplaces unmapped ·{" "}
                {data.quality.unverifiedNationalities} nationalities unverified
                {" · "}{data.archivedPlayers?.length ?? 0} players archived
              </p>
              {data.quality.warnings.length > 0 && (
                <>
                  <button
                    className="text-button"
                    onClick={() => setMenu(!menu)}
                    aria-expanded={menu}
                  >
                    {menu ? "Hide" : "Show"} data notes {menu ? "−" : "+"}
                  </button>
                  {menu && (
                    <ul>
                      {data.quality.warnings.map((w, i) => (
                        <li key={i}>{w}</li>
                      ))}
                    </ul>
                  )}
                </>
              )}
            </div>
          </div>
          </>}
        </section>
      </main>
      <footer>
        <div>
          <span className="footer-wordmark">In The NHL</span>{" "}
          <a className="footer-muted" href="/about/">About</a>
        </div>
        <div>
          DATA: NHL · MAP:{" "}
          <a href="https://openfreemap.org/" target="_blank" rel="noreferrer">
            OPENFREEMAP
          </a>{" "}
          /{" "}
          <a href="https://openmaptiles.org/" target="_blank" rel="noreferrer">
            OPENMAPTILES
          </a>{" "}
          /{" "}
          <a
            href="https://www.openstreetmap.org/copyright"
            target="_blank"
            rel="noreferrer"
          >
            OPENSTREETMAP CONTRIBUTORS
          </a>{" "}
          · BIRTHPLACE DATA:{" "}
          <a href="https://www.geonames.org/" target="_blank" rel="noreferrer">
            GEONAMES
          </a>
        </div>
      </footer>
    </div>
  );
}
const JourneyApp = lazy(() => import("./JourneyApp"));
const isJourney = /^\/journey(?:\/|\/index\.html)?$/.test(location.pathname);
createRoot(document.getElementById("root")!).render(isJourney ? <Suspense fallback={<main className="state">Loading the journey…</main>}><JourneyApp /></Suspense> : <App />);
