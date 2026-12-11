import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';

/** Public HTTPS checks; no credentials or Cloudflare account access are needed. */
export async function verifyLive(fetcher = fetch) {
  const checks = [];
  const options = () => ({
    redirect: 'manual',
    signal: AbortSignal.timeout(20000),
    headers: {
      'User-Agent': 'InTheNHL-Health-Check/1.0 (+https://github.com/HeikkiVesanto/inthenhl)',
      Accept: 'text/html, application/json, text/plain, */*;q=0.8',
    },
  });
  for (const [host, title] of [
    ['inthenhl.com', 'International players in the NHL'],
    ['finns.inthenhl.com', 'Finns in the NHL'],
    ['swedes.inthenhl.com', 'Swedes in the NHL'],
  ]) {
    const root = `https://${host}/`;
    const response = await fetcher(root, options());
    if (response.status === 403 && response.headers.get('cf-mitigated') === 'challenge') {
      checks.push({ host, status: 'challenged', reason: 'Cloudflare challenged this automated request; page checks could not run.' });
      continue;
    }
    const html = await response.text();
    assert.equal(response.status, 200, `${host}: HTML status; server=${response.headers.get('server')}; mitigation=${response.headers.get('cf-mitigated')}; title=${html.match(/<title>(.*?)<\/title>/is)?.[1] ?? html.slice(0,200)}`);
    assert.ok(html.includes(`<title>${title}`), `${host}: page title`);
    assert.ok(response.headers.get('link')?.includes(`<${root}>`), `${host}: canonical URL`);
    assert.ok(!response.headers.get('x-robots-tag')?.includes('noindex'), `${host}: production indexing`);
    assert.ok(response.headers.get('content-security-policy'), `${host}: security headers`);
    const policy = new Map(response.headers.get('content-security-policy').split(';').map(directive => {
      const [name, ...sources] = directive.trim().split(/\s+/);
      return [name, sources];
    }));
    assert.ok(policy.get('script-src')?.includes('https://static.cloudflareinsights.com'), `${host}: analytics script allowed by security policy`);
    assert.ok(policy.get('connect-src')?.includes('https://cloudflareinsights.com') && policy.get('connect-src')?.includes("'self'"), `${host}: analytics reporting allowed by security policy`);

    const dataResponse = await fetcher(`${root}data/dataset.json`, options());
    assert.equal(dataResponse.status, 200, `${host}: dataset status`);
    const dataset = await dataResponse.json();
    assert.equal(dataset.schemaVersion, 1, `${host}: dataset version`);
    assert.equal(dataset.teams?.length, 32, `${host}: complete NHL teams`);
    assert.ok(dataset.players?.length > 0, `${host}: nonempty roster`);
    assert.ok(dataset.players.every(player => !['CAN', 'USA'].includes(player.nationality)), `${host}: international roster`);

    const robots = await fetcher(`${root}robots.txt`, options());
    assert.equal(robots.status, 200, `${host}: robots status`);
    const robotsText = await robots.text();
    assert.ok(robotsText.includes('Allow: /') && robotsText.includes(`${root}sitemap.xml`), `${host}: robots and sitemap`);
    checks.push({ host, players: dataset.players.length, status: 'passed' });
  }
  for (const alias of ['finnish', 'suomalaiset', 'suomi']) {
    const path = '/a%20b?country=FIN&view=connections';
    const response = await fetcher(`https://${alias}.inthenhl.com${path}`, options());
    if (response.status === 403 && response.headers.get('cf-mitigated') === 'challenge') {
      checks.push({ host: `${alias}.inthenhl.com`, status: 'challenged', reason: 'Cloudflare challenged this automated request; redirect checks could not run.' });
      continue;
    }
    assert.equal(response.status, 308, `${alias}: permanent redirect`);
    assert.equal(response.headers.get('location'), `https://finns.inthenhl.com${path}`, `${alias}: preserved path and query`);
    checks.push({ host: `${alias}.inthenhl.com`, status: 'passed' });
  }
  return checks;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // Allow first-deployment DNS and certificates a short propagation window.
  for (let attempt = 1; attempt <= 8; attempt++) {
    try {
      const checks = await verifyLive();
      for (const check of checks.filter(check => check.status === 'challenged')) {
        console.log(`::warning::${check.host}: ${check.reason} This is not a successful public-site check.`);
      }
      console.log(JSON.stringify({ checks }));
      break;
    } catch (error) {
      if (attempt === 8 || error.actual === 403) throw error;
      console.log(`Public HTTPS check ${attempt}/8 is not ready: ${error.message}. Retrying in 15 seconds.`);
      await new Promise(resolve => setTimeout(resolve, 15000));
    }
  }
}
