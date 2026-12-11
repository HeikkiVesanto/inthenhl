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
    assert.equal(JSON.parse(first).locations[1].note, 'keep this');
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
