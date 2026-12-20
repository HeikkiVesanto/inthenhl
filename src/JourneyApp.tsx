import {useEffect, useMemo, useState} from "react";
import type {Dataset} from "./model";
import JourneyMap from "./JourneyMap";
import {journeyStep, journeyStops} from "./journey";
import {seasonLabel, seasonRange} from "./profile";
import {PlayerPhoto, SeasonStats} from "./PlayerDetails";
import {flagColors} from "./branding";

export default function JourneyApp() {
  const [data, setData] = useState<Dataset | null>(null);
  const [error, setError] = useState(false);
  const [playerId, setPlayerId] = useState(() => Number(new URLSearchParams(location.search).get("player")));
  const [requestedStep, setRequestedStep] = useState(() => new URLSearchParams(location.search).get("step"));
  useEffect(() => {
    const abort = new AbortController();
    void fetch("/data/dataset.json", {signal: abort.signal}).then(response => {
      if (!response.ok) throw Error("Dataset unavailable");
      return response.json();
    }).then((dataset: Dataset) => {if (dataset.schemaVersion !== 1 || !Array.isArray(dataset.players)) throw Error("Invalid dataset"); setData(dataset);})
      .catch(e => {if (e.name !== "AbortError") setError(true);});
    return () => abort.abort();
  }, []);
  useEffect(() => {
    const restore = () => {const params = new URLSearchParams(location.search); setPlayerId(Number(params.get("player"))); setRequestedStep(params.get("step"));};
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, []);
  const archived = data?.archivedPlayers?.find(p => p.id === playerId);
  const player = data?.players.find(p => p.id === playerId) ?? archived;
  const teamName = data?.teams.find(team => team.id === player?.team)?.name ?? player?.team;
  const country = data?.countries.find(c => c.code === player?.nationality);
  const brand = country?.label || "Internationals";
  const home = country ? `https://${country.slug}.inthenhl.com/` : "/";
  useEffect(() => {
    document.title = player ? `${player.name} — Journey to the NHL | ${brand} In The NHL` : "Player career journey | In The NHL";
  }, [player, brand]);
  const stops = useMemo(() => player && data ? journeyStops(player, data.teams) : [], [player, data]);
  const step = journeyStep(requestedStep, stops.length);
  const stop = stops[step];
  const changeStep = (next: number) => {
    const index = journeyStep(String(next), stops.length);
    setRequestedStep(String(index));
    const params = new URLSearchParams(); params.set("player", String(playerId)); if (index) params.set("step", String(index));
    history.replaceState(null, "", `/journey/?${params}`);
  };
  const mapped = stops.filter(s => s.coordinates && !s.fallbackFrom).length;
  const fallbackCount = stops.filter(s => s.fallbackFrom).length;
  const counter = stop ? `Stop ${step + 1} of ${stops.length}` : "";
  return <div className="app journey-page" style={{"--country-color": flagColors[player?.nationality || ""] || "#347b36"} as React.CSSProperties}>
    <header className="header"><a className="wordmark" href={home} aria-label={`${brand} In The NHL home`}><span><span className="country-name">{brand} </span>In The NHL</span></a><a className="about-link" href={archived ? `${home}?tab=archive` : player ? `${home}?country=${player.nationality}&player=${player.id}` : home}>{archived ? "Back to archive" : "Back to the player map"}</a></header>
    <main className="journey-content">
      <p className="kicker">JOURNEY TO THE NHL</p>
      {error ? <div role="alert"><h1>The journey couldn’t be loaded.</h1><p>Please reload this page to try again.</p></div> : !data ? <p role="status">Loading the player’s journey…</p> : !player ? <>
        <h1>Choose a player</h1><label htmlFor="journey-player">Player</label><select id="journey-player" value="" onChange={event => {setPlayerId(Number(event.target.value)); setRequestedStep(null); history.replaceState(null, "", `/journey/?player=${event.target.value}`);}}><option value="" disabled>Select a player</option>{[...data.players].sort((a,b) => a.name.localeCompare(b.name)).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
      </> : <>
        <div className="journey-profile">
          <div className="journey-identity">
            <PlayerPhoto player={player} />
            <div>
              <h1>{player.name}</h1>
              <p className="journey-team">{(archived || player.rosterSource === "retained") && "Last known team · "}{teamName}</p>
            </div>
          </div>
          <div className="journey-season">
            <span className="kicker">{player.stats && seasonLabel(player.stats.season)} NHL REGULAR SEASON</span>
            <SeasonStats player={player} />
          </div>
        </div>
        {archived && <p>Archived journey · Last seen {archived.lastSeen.slice(0, 10)}</p>}
        <p className="journey-intro">From {player.birthCity || "their birthplace"} through their recorded clubs. Follow each stop with the arrows.</p>

        <div className="journey-workspace">
          <div className="journey-map-wrap"><JourneyMap key={player.id} stops={stops} step={step} onStep={changeStep} />
            {(player.nationality === "RUS" || player.nationality === "BLR") && <div className="solidarity-banner journey-solidarity"><span className="ukraine-flag" role="img" aria-label="Flag of Ukraine" /><strong>Slava Ukraini!</strong></div>}
          </div>
        <nav className="journey-navigation" aria-label="Journey steps">
          <button disabled={step === 0} onClick={() => changeStep(step - 1)} aria-label="Previous journey stop">← Previous</button>
          <div aria-live="polite"><small>{counter}</small><strong>{stop?.name}</strong>{stop?.fallbackFrom ? <span className="journey-location-state">Using previous club location</span> : stop && !stop.coordinates && <span className="journey-location-state">Location pending</span>}</div>
          <button disabled={step === stops.length - 1} onClick={() => changeStep(step + 1)} aria-label="Next journey stop">Next →</button>
        </nav>
          {stop && <section className="journey-stop" aria-label="Current journey stop">
            <p className="kicker">{stop.league}</p><h2>{stop.name}</h2>
            {stop.firstSeason && stop.lastSeason && <p>{seasonRange(stop.firstSeason, stop.lastSeason)} · {stop.seasons.length} {stop.seasons.length === 1 ? "season" : "seasons"}</p>}
            {step === 0 ? <p>The NHL’s recorded birthplace, which may differ from where the player grew up.</p> : <>
              <dl className="journey-stats">
                {(player.position === "G" ? [["Games", stop.gamesPlayed], ["Wins", stop.wins], ["Shutouts", stop.shutouts]] : [["Games", stop.gamesPlayed], ["Goals", stop.goals], ["Assists", stop.assists], ["Points", stop.points]]).map(([label, value]) => <div key={String(label)}><dt>{label}</dt><dd>{value ?? "—"}</dd></div>)}
              </dl>
              <p className="journey-note">Recorded regular-season totals. A dash means a complete regular-season figure is unavailable for this stop.</p>
            </>}
            {stop.orderUncertain && <p className="journey-warning">This club overlaps another recorded club in the same season. The exact move order isn’t supplied.</p>}
            {stop.fallbackFrom ? <p className="journey-warning">Club location unavailable. Shown at {stop.fallbackFrom}’s location{stop.city ? ` in ${stop.city}` : ""}.</p> : stop.coordinates ? <p className="journey-note">{stop.city}{step ? " · Club city reference point, not a historical arena location." : ""} {stop.source && <a href={stop.source} target="_blank" rel="noreferrer">Location source ↗</a>}</p> : <p className="journey-warning">Location not mapped yet. This stop stays in the journey; no connecting line is drawn across the gap.</p>}
          </section>}
        </div>
        <p className="journey-note">{mapped} of {stops.length} stops have known locations.{fallbackCount > 0 && ` ${fallbackCount} ${fallbackCount === 1 ? "stop uses" : "stops use"} the previous club’s location as a fallback.`} Lines link adjacent recorded stops; they do not represent actual travel routes. Club history can be incomplete, and overlapping junior/senior or same-season teams may not form a single transfer sequence.</p>
        {stops.length === 1 && <p>Club-by-club journey history is currently unavailable for this player.</p>}
        <details className="journey-timeline"><summary>All journey stops ({stops.length})</summary><ol>{stops.map((s, index) => <li key={s.id}><button onClick={() => changeStep(index)} aria-current={index === step ? "step" : undefined}><span>{index}</span><div><strong>{s.name}</strong><small>{s.league}{s.firstSeason && s.lastSeason ? ` · ${seasonRange(s.firstSeason, s.lastSeason)} · ${s.seasons.length} ${s.seasons.length === 1 ? "season" : "seasons"}` : ""}{s.fallbackFrom ? " · Previous club location" : !s.coordinates ? " · Location pending" : ""}</small></div></button></li>)}</ol></details>
        <p className="journey-note">History: NHL · City points: <a href="https://www.geonames.org/" target="_blank" rel="noreferrer">GeoNames</a> and linked club sources.</p>
      </>}
    </main>
  </div>;
}
