import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { clubKey, collectUnmapped, generate } from './club-locations.mjs';

const registry = () => ({ schemaVersion: 1, locations: [{ names: ['Kärpät'], leagues: ['Liiga'], city: 'Oulu', coordinates: [25.46816, 65.01236], source: 'https://example.com/oulu' }] });
const dataset = () => ({ teams: [{ name: 'Washington Capitals' }], players: [{ id: 1, name: 'One', career: { journey: [{ name: 'Karpat', league: 'Liiga' }, { name: 'Karpat', league: 'Other' }, { name: 'Washington Capitals', league: 'NHL' }, { name: 'Unknown', league: 'AHL' }, { name: 'Unknown', league: 'AHL' }] } }, { id: 2, name: 'Two', career: { otherClubs: [{ name: 'Unknown', league: 'AHL' }] } }] });

test('normalizes names and keeps league collisions unresolved', () => {
  assert.equal(clubKey('Kärpät'), clubKey('Karpat'));
  const r = registry();
  const result = collectUnmapped(dataset(), r);
  assert.deepEqual(result.clubs.map(c => [c.name, c.league, c.players.length]), [['Unknown', 'AHL', 2], ['Karpat', 'Other', 1]]);
  assert.equal(r.locations.length, 3);
});

test('rejects invalid manually entered coordinates and sources', () => {
  for (const coords of [[181, 1], [1, -91], [1, NaN], [1]]) {
    const r = registry(); r.locations[0].coordinates = coords;
    assert.throws(() => collectUnmapped(dataset(), r), /coordinates/);
  }
  const r = registry(); r.locations[0].source = 'http://example.com';
  assert.throws(() => collectUnmapped(dataset(), r), /HTTPS/);
});

test('accepts a coordinate source without overwriting authored fields', () => {
  const r = registry();
  r.locations[0].source = null;
  r.locations[0].coordinateSource = 'https://example.com/city';
  const before = JSON.stringify(r.locations[0]);
  assert.equal(collectUnmapped(dataset(), r).unmappedCount, 2);
  assert.equal(JSON.stringify(r.locations[0]), before);
});

test('preserves manual entries and generates idempotently', async () => {
  const root = await mkdtemp(join(tmpdir(), 'clubs-'));
  try {
    await mkdir(join(root, 'data')); await mkdir(join(root, 'public/data'), { recursive: true });
    const r = registry(); r.locations.push({ names: ['Unknown'], leagues: ['AHL'], city: null, coordinates: null, source: null, note: 'keep this' });
    await writeFile(join(root, 'data/club_locations.json'), JSON.stringify(r));
    await writeFile(join(root, 'public/data/dataset.json'), JSON.stringify(dataset()));
    assert.equal(await generate(root), 2);
    const path = join(root, 'data/club_locations.json');
    const first = await readFile(path, 'utf8');
    assert.equal(JSON.parse(first).locations.find(entry => entry.names.includes('Unknown')).note, 'keep this');
    const pending = await readFile(join(root, 'data/unmapped_clubs.json'), 'utf8');
    await generate(root);
    assert.equal(await readFile(path, 'utf8'), first);
    assert.equal(await readFile(join(root, 'data/unmapped_clubs.json'), 'utf8'), pending);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('rejects conflicting manual coordinates for the same normalized club and league', () => {
  const r = registry();
  r.locations.push({...r.locations[0], names: ['Karpat'], coordinates: [24, 64]});
  assert.throws(() => collectUnmapped(dataset(), r), /Conflicting coordinates/);
});

test('preserves edits to the club list after mapping, disappearance, and repeated refreshes', () => {
  const edited = {schemaVersion: 1, clubs: [{name: 'Unknown', league: 'AHL', coordinates: [24.5, 65], city: 'Verified town', source: 'https://example.com/evidence', note: 'My research', players: []}]};
  const result = collectUnmapped(dataset(), registry(), edited);
  assert.equal(result.unmappedCount, 2);
  assert.deepEqual(result.clubs.find(c => c.name === 'Unknown').coordinates, [24.5, 65]);
  assert.equal(result.clubs.find(c => c.name === 'Unknown').note, 'My research');
  assert.equal(result.clubs.find(c => c.name === 'Unknown').playerCount, 2);
  const absent = collectUnmapped({teams: [], players: []}, registry(), result);
  assert.equal(absent.clubs.find(c => c.name === 'Unknown').source, 'https://example.com/evidence');
  assert.deepEqual(collectUnmapped({teams: [], players: []}, registry(), absent), absent);
  assert.deepEqual(edited.clubs[0].players, []);
});

test('invalid edits fail before either file is rewritten', async () => {
  const root = await mkdtemp(join(tmpdir(), 'clubs-edits-'));
  try {
    await mkdir(join(root, 'data')); await mkdir(join(root, 'public/data'), {recursive: true});
    const registryText = JSON.stringify(registry());
    const editableText = JSON.stringify({clubs: [{name: 'Unknown', league: 'AHL', coordinates: [181, 1], city: 'Town', source: 'https://example.com'}]});
    await writeFile(join(root, 'data/club_locations.json'), registryText);
    await writeFile(join(root, 'data/unmapped_clubs.json'), editableText);
    await writeFile(join(root, 'public/data/dataset.json'), JSON.stringify(dataset()));
    await assert.rejects(generate(root), /coordinates/);
    assert.equal(await readFile(join(root, 'data/club_locations.json'), 'utf8'), registryText);
    assert.equal(await readFile(join(root, 'data/unmapped_clubs.json'), 'utf8'), editableText);
  } finally { await rm(root, {recursive: true, force: true}); }
});

test('preserves saved report edits while the registry remains authoritative', async () => {
  const root = await mkdtemp(join(tmpdir(), 'clubs-saved-'));
  try {
    await mkdir(join(root, 'data')); await mkdir(join(root, 'public/data'), {recursive: true});
    await writeFile(join(root, 'data/club_locations.json'), JSON.stringify(registry()));
    await writeFile(join(root, 'public/data/dataset.json'), JSON.stringify(dataset()));
    await generate(root);
    const path = join(root, 'data/unmapped_clubs.json');
    const saved = JSON.parse(await readFile(path, 'utf8'));
    Object.assign(saved.clubs.find(c => c.name === 'Unknown'), {coordinates: [25, 65], city: 'Manual city', source: 'https://example.com/manual', note: 'Keep my note'});
    await writeFile(path, JSON.stringify(saved));
    assert.equal(await generate(root), 2);
    const after = await readFile(path, 'utf8');
    const club = JSON.parse(after).clubs.find(c => c.name === 'Unknown');
    assert.deepEqual(club.coordinates, [25, 65]);
    assert.equal(club.city, 'Manual city');
    assert.equal(club.note, 'Keep my note');
    await generate(root);
    assert.equal(await readFile(path, 'utf8'), after);
  } finally { await rm(root, {recursive: true, force: true}); }
});
