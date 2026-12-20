import type {Player, Team} from "./model";
import {iceTime, percentage, playerAge, seasonLabel, seasonRange} from "./profile";

type Stat = [string, string | number | null | undefined];
function Stats({values}: {values: Stat[]}) {
  return <dl className="extra-stats">{values.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value ?? "—"}</dd></div>)}</dl>;
}
const decimal = (value: number | null | undefined, places: number) => value == null ? "—" : value.toFixed(places);

export function PlayerPhoto({player: p}: {player: Player}) {
  return p.profile?.headshot && <img key={p.id} className="player-headshot" src={p.profile.headshot} alt={p.name} onError={e => {e.currentTarget.hidden = true;}} />;
}

export function SeasonStats({player}: {player: Player}) {
  const stats = player.stats;
  const goalie = player.position === "G";
  return <div className="profile-stats" aria-label="NHL regular-season totals">
      <div><strong>{stats?.gamesPlayed ?? "—"}</strong><small>GP</small></div>
      <div><strong>{goalie ? stats?.wins ?? "—" : stats?.goals ?? "—"}</strong><small>{goalie ? "WINS" : "GOALS"}</small></div>
      <div><strong>{goalie ? decimal(stats?.savePct, 3) : stats?.assists ?? "—"}</strong><small>{goalie ? "SV%" : "ASSISTS"}</small></div>
      <div><strong>{goalie ? decimal(stats?.goalsAgainstAverage, 2) : stats?.points ?? "—"}</strong><small>{goalie ? "GAA" : "POINTS"}</small></div>
    </div>;
}

export default function PlayerDetails({player: p, team, onClose}: {player: Player; team?: Team; onClose: () => void}) {
  const age = playerAge(p.profile?.birthDate);
  const hand = p.profile?.shootsCatches;
  const draft = p.profile?.draft;
  const stats = p.stats;
  const career = p.career;
  const totals = career?.totals;
  const goalie = p.position === "G";
  const extra: Stat[] = goalie ? [
    ["Wins", stats?.wins], ["Losses", stats?.losses], ["OT losses", stats?.otLosses],
    ["Save percentage", decimal(stats?.savePct, 3)], ["Goals-against average", decimal(stats?.goalsAgainstAverage, 2)],
    ["Shutouts", stats?.shutouts], ["Starts", stats?.gamesStarted], ["Saves", stats?.saves], ["Shots against", stats?.shotsAgainst],
  ] : [
    ["Shots", stats?.shots], ["Shooting percentage", percentage(stats?.shootingPct)],
    ["Plus/minus", stats?.plusMinus], ["Penalty minutes", stats?.penaltyMinutes],
    ["Points per game", decimal(stats?.pointsPerGame, 2)], ["Ice time per game", iceTime(stats?.timeOnIcePerGame)],
    ["Power-play goals", stats?.ppGoals], ["Power-play points", stats?.ppPoints], ["Faceoff win percentage", percentage(stats?.faceoffWinPct)],
  ];
  return <div className="detail">
    <div className="profile-header">
      <span className="kicker">PLAYER PROFILE / {p.nationality}</span>
      <button type="button" className="close" aria-label="Close player details" onClick={onClose}>×</button>
    </div>
    <div className="profile-heading">
      <PlayerPhoto player={p} />
      <div><h3>{p.name}</h3><div className="profile-bio">{[
        age !== null ? `Age ${age}` : "",
        hand ? `${goalie ? "Catches" : "Shoots"} ${hand === "L" ? "left" : "right"}` : "",
      ].filter(Boolean).join(" · ")}</div></div>
    </div>
    <SeasonStats player={p} />
    <div className="detail-grid">
      <div><small>{p.rosterSource === "retained" ? "LAST KNOWN TEAM" : "TEAM"}</small><strong>{team?.name || p.team}</strong></div>
      <div><small>POSITION / NO.</small><strong>{p.position} / {p.number ?? "—"}</strong></div>
      <div><small>BORN</small><strong>{[p.birthCity, p.birthStateProvince, p.birthCountry].filter(Boolean).join(", ") || "Unavailable"}</strong></div>
      <div><small>HEIGHT / WEIGHT</small><strong>{p.profile?.heightCm != null ? `${p.profile.heightCm} cm` : "—"} / {p.profile?.weightKg != null ? `${p.profile.weightKg} kg` : "—"}</strong></div>
    </div>
    <a className="journey-link" href={`/journey/?player=${p.id}`} target="_blank" rel="noopener noreferrer" aria-label={`Journey to the NHL for ${p.name} (opens in a new tab)`}>Journey to the NHL ↗</a>
    <details className="profile-section">
      <summary>More stats</summary>
      <p>{stats ? seasonLabel(stats.season) + " · " : ""}NHL regular season</p>
      <Stats values={extra} />
    </details>
    <details className="profile-section">
      <summary>Draft &amp; career</summary>
      <h4>NHL draft</h4>
      {draft ? <Stats values={[["Year", draft.year], ["Round", draft.round], ["Overall pick", draft.overallPick], ...(draft.teamAbbrev ? [["Drafted by", draft.teamAbbrev] as Stat] : [])]} /> : <p>Draft details unavailable.</p>}
      {career ? <>
        <h4>NHL career</h4>
        <Stats values={[["Seasons played", career.nhlSeasons], ["First NHL season", career.firstNhlSeason ? seasonLabel(career.firstNhlSeason) : "—"]]} />
        <p>Regular-season career totals</p>
        <Stats values={goalie ? [["Games", totals?.gamesPlayed], ["Wins", totals?.wins], ["Shutouts", totals?.shutouts], ["Save percentage", decimal(totals?.savePct, 3)], ["Goals-against average", decimal(totals?.goalsAgainstAverage, 2)]] : [["Games", totals?.gamesPlayed], ["Goals", totals?.goals], ["Assists", totals?.assists], ["Points", totals?.points]]} />
        <h4>NHL teams</h4>
        {career.nhlTeams.length ? <ul className="career-clubs">{career.nhlTeams.map(c => <li key={c.name}><strong>{c.name}</strong><small>{seasonRange(c.firstSeason, c.lastSeason)}</small></li>)}</ul> : <p>No NHL team history recorded.</p>}
        <h4>Other clubs</h4>
        <p>Includes home-country and junior clubs where recorded.</p>
        {career.otherClubs.length ? <ul className="career-clubs">{career.otherClubs.map(c => <li key={c.name + "|" + c.league}><strong>{c.name}</strong><small>{c.league} · {seasonRange(c.firstSeason, c.lastSeason)}</small></li>)}</ul> : <p>No other club history recorded.</p>}
        <p>First and last recorded seasons shown; records may have gaps.</p>
      </> : <p>Career history unavailable.</p>}
    </details>
    {p.nationalityBasis === "birth-country" && <p>Nationality based on birth country; not independently verified.</p>}
    {p.rosterSource === "retained" && <p>Retained from a previous roster; current status is unknown.</p>}
  </div>;
}
