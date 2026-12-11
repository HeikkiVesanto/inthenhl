import { test } from 'node:test';
import assert from 'node:assert/strict';
import { verifyLive } from './verify-live.mjs';
import { readFileSync } from 'node:fs';
const livePolicy = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8').match(/Content-Security-Policy: (.+)/)[1];

function site({ wrongCanonical = false, missingTeam = false, wrongRedirect = false, blockedAnalytics = false, blockedReporting = false } = {}) {
  return async input => {
    const url = new URL(input);
    const root = `${url.origin}/`;
    if (['finnish', 'suomalaiset', 'suomi'].includes(url.hostname.split('.')[0])) {
      return new Response(null, { status: 308, headers: { location: `https://finns.inthenhl.com${wrongRedirect ? '/' : url.pathname + url.search}` } });
    }
    if (url.pathname === '/data/dataset.json') return Response.json({ schemaVersion: 1, teams: Array(missingTeam ? 31 : 32).fill({}), players: [{ nationality: 'FIN' }] });
    if (url.pathname === '/robots.txt') return new Response(`User-agent: *\nAllow: /\nSitemap: ${root}sitemap.xml\n`);
    return new Response(`<title>${url.hostname.startsWith('finns.') ? 'Finns' : url.hostname.startsWith('swedes.') ? 'Swedes' : 'International players'} in the NHL | InTheNHL</title>`, {
      headers: { link: `<${wrongCanonical ? 'https://wrong.example/' : root}>; rel="canonical"`, 'content-security-policy': blockedAnalytics ? livePolicy.replace('https://static.cloudflareinsights.com', '') : blockedReporting ? livePolicy.replace('https://cloudflareinsights.com', '') : livePolicy },
    });
  };
}
test('root, Finnish, Swedish and alias hosts pass the live contract', async () => {
  assert.equal((await verifyLive(site())).length, 6);
});
test('wrong country canonical fails verification', async () => {
  await assert.rejects(verifyLive(site({ wrongCanonical: true })), /canonical URL/);
});
test('security policies blocking analytics fail verification', async () => {
  await assert.rejects(verifyLive(site({ blockedAnalytics: true })), /analytics script allowed/);
  await assert.rejects(verifyLive(site({ blockedReporting: true })), /analytics reporting allowed/);
});
test('incomplete published data fails verification', async () => {
  await assert.rejects(verifyLive(site({ missingTeam: true })), /complete NHL teams/);
});
test('an alias losing paths or filters fails verification', async () => {
  await assert.rejects(verifyLive(site({ wrongRedirect: true })), /preserved path and query/);
});
test('a Cloudflare bot challenge is reported as an unverified check', async () => {
  const checks = await verifyLive(async () => new Response('Just a moment...', { status: 403, headers: { 'cf-mitigated': 'challenge' } }));
  assert.equal(checks.length, 6);
  assert.ok(checks.every(check => check.status === 'challenged'));
});
test('an ordinary forbidden response still fails verification', async () => {
  await assert.rejects(verifyLive(async () => new Response('Forbidden', { status: 403 })), /HTML status/);
});
