import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const clubKey = (value) => String(value ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const pairKey = (name, league) => `${clubKey(name)}|${clubKey(league)}`;
const locationSource = entry => typeof entry.source === 'string' && entry.source.trim() ? entry.source : entry.coordinateSource;
const hasLocation = (entry) => Array.isArray(entry.coordinates) && typeof entry.city === 'string' && entry.city.trim() && typeof locationSource(entry) === 'string' && locationSource(entry).startsWith('https://');

export function validateRegistry(registry) {
  if (!registry || registry.schemaVersion !== 1 || !Array.isArray(registry.locations)) throw new Error('Invalid club locations registry');
  const mapped = new Map();
  for (const [index, entry] of registry.locations.entries()) {
    if (!Array.isArray(entry.names) || !entry.names.length || !entry.names.every(x => typeof x === 'string' && x.trim()) || !Array.isArray(entry.leagues) || !entry.leagues.length || !entry.leagues.every(x => typeof x === 'string' && x.trim())) throw new Error(`Invalid names or leagues at location ${index}`);
    if (entry.coordinates != null) {
      const c = entry.coordinates;
      if (!Array.isArray(c) || c.length !== 2 || !c.every(Number.isFinite) || Math.abs(c[0]) > 180 || Math.abs(c[1]) > 90) throw new Error(`Invalid coordinates at location ${index}`);
      if (typeof entry.city !== 'string' || !entry.city.trim()) throw new Error(`City required at location ${index}`);
      try { if (new URL(locationSource(entry)).protocol !== 'https:') throw new Error(); } catch { throw new Error(`HTTPS source or coordinateSource required at location ${index}`); }
      for (const name of entry.names) for (const league of entry.leagues) {
        const key = pairKey(name, league), previous = mapped.get(key);
        if (previous && (previous[0] !== c[0] || previous[1] !== c[1])) throw new Error(`Conflicting coordinates for ${name} / ${league}`);
        mapped.set(key, c);
      }
    }
  }
}

export function collectUnmapped(dataset, registry, previous = { clubs: [] }) {
  validateRegistry(registry);
  if (!Array.isArray(previous.clubs)) throw new Error('Invalid editable clubs list');
  const manualLocations = previous.clubs.map(club => ({ names: [club.name], leagues: [club.league], city: club.city, coordinates: club.coordinates, source: club.source }));
  // Preserve earlier edits in the report, including incomplete source notes.
  // club_locations.json is the authoritative source used by the maps.
  validateRegistry({ schemaVersion: 1, locations: manualLocations.map(entry => ({...entry, coordinates: null})) });
  for (const entry of manualLocations) {
    const c = entry.coordinates;
    if (c != null && (!Array.isArray(c) || c.length !== 2 || !c.every(Number.isFinite) || Math.abs(c[0]) > 180 || Math.abs(c[1]) > 90)) throw new Error('Invalid saved report coordinates');
  }
  const represented = new Set(), located = new Set();
  for (const entry of registry.locations) for (const name of entry.names) for (const league of entry.leagues) {
    const key = pairKey(name, league);
    represented.add(key);
    if (hasLocation(entry)) located.add(key);
  }
  const nhlNames = new Set((dataset.teams || []).map(team => clubKey(team.name)));
  nhlNames.add('montralcanadiens');
  const pending = new Map(), current = new Map();
  for (const player of dataset.players || []) {
    const career = player.career || {};
    const stops = Array.isArray(career.journey) ? career.journey : [...(career.nhlTeams || []).map(team => ({ ...team, league: 'NHL' })), ...(career.otherClubs || [])];
    for (const stop of stops) {
      const { name, league } = stop;
      if (typeof name !== 'string' || !name.trim() || typeof league !== 'string' || !league.trim()) continue;
      const key = pairKey(name, league);
      if (!current.has(key)) current.set(key, new Map());
      current.get(key).set(player.id, { id: player.id, name: player.name });
      if (located.has(key) || (clubKey(league) === 'nhl' && nhlNames.has(clubKey(name)))) continue;
      if (!pending.has(key)) pending.set(key, { name, league, players: new Map() });
      pending.get(key).players.set(player.id, { id: player.id, name: player.name });
      if (!represented.has(key)) {
        registry.locations.push({ names: [name], leagues: [league], city: null, coordinates: null, source: null });
        represented.add(key);
      }
    }
  }
  const saved = new Map();
  for (const club of previous.clubs) {
    const key = pairKey(club.name, club.league);
    if (saved.has(key)) throw new Error(`Duplicate editable club: ${club.name} / ${club.league}`);
    saved.set(key, { ...club });
  }
  for (const { name, league } of pending.values()) {
    const key = pairKey(name, league);
    if (!saved.has(key)) saved.set(key, { name, league, coordinates: null, city: null, source: null });
  }
  const clubs = [...saved.entries()].map(([key, club]) => {
    const players = current.get(key);
    return players ? { ...club, playerCount: players.size, players: [...players.values()].sort((a, b) => a.name.localeCompare(b.name) || a.id - b.id) } : club;
  });
  clubs.sort((a, b) => (b.playerCount ?? b.players?.length ?? 0) - (a.playerCount ?? a.players?.length ?? 0) || a.name.localeCompare(b.name) || a.league.localeCompare(b.league));
  return { ...previous, schemaVersion: 1, instructions: 'Edit data/club_locations.json to update journey maps. Earlier edits in this report, including coordinates and notes, are preserved and resolved entries remain saved. New missing clubs are added automatically. count includes saved entries; unmappedCount is the current unresolved total.', count: clubs.length, unmappedCount: pending.size, clubs };
}

async function writeIfChanged(path, value) {
  const content = `${JSON.stringify(value, null, 2)}\n`;
  let previous;
  try { previous = await readFile(path, 'utf8'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (previous !== content) await writeFile(path, content);
}

export function alphabetizeRegistry(registry) {
  const compare = new Intl.Collator('en', {sensitivity: 'base', numeric: true}).compare;
  for (const entry of registry.locations) {
    entry.names.sort(compare);
    entry.leagues.sort(compare);
  }
  registry.locations.sort((a, b) => compare(a.names[0], b.names[0]) || compare(a.leagues.join('|'), b.leagues.join('|')));
}

export async function generate(root) {
  const registryPath = resolve(root, 'data/club_locations.json');
  const registry = JSON.parse(await readFile(registryPath, 'utf8'));
  const dataset = JSON.parse(await readFile(resolve(root, 'public/data/dataset.json'), 'utf8'));
  const editablePath = resolve(root, 'data/unmapped_clubs.json');
  let previous;
  try { previous = JSON.parse(await readFile(editablePath, 'utf8')); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  const unmapped = collectUnmapped(dataset, registry, previous);
  alphabetizeRegistry(registry);
  await writeIfChanged(registryPath, registry);
  await writeIfChanged(editablePath, unmapped);
  return unmapped.unmappedCount;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  generate(root).then(count => console.log(`Unmapped career clubs: ${count}`)).catch(error => { console.error(error.message); process.exitCode = 1; });
}
