import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aliasTarget, createHandler } from './routing.mjs';
const countries = [{ code: 'FIN', slug: 'finns' }, { code: 'SWE', slug: 'swedes' }];
test('all Finnish aliases preserve encoded path and query over HTTPS', () => {
  for (const alias of ['finnish', 'suomalaiset', 'suomi']) assert.equal(aliasTarget(`http://${alias}.inthenhl.com/a%20b?x=1&country=FIN`), 'https://finns.inthenhl.com/a%20b?x=1&country=FIN');
  assert.equal(aliasTarget('https://suomi.inthenhl.com.evil.example/'), null);
});
test('HTML selects build-time country shell; assets pass through', async () => {
  const paths = [];
  const env = { ASSETS: { fetch: async request => { paths.push(new URL(request.url).pathname); return new Response('HTML', { headers: { 'X-Robots-Tag': 'noindex, follow' } }); } } };
  const fetch = createHandler(countries);
  const response = await fetch(new Request('https://finns.inthenhl.com/?player=1'), env);
  assert.equal(paths[0], '/country-pages/finns.html');
  assert.match(response.headers.get('Link'), /finns\.inthenhl\.com/);
  assert.equal(response.headers.get('X-Robots-Tag'), null);
  await fetch(new Request('https://inthenhl.com/assets/app.js'), env);
  assert.equal(paths[1], '/assets/app.js');
  const redirect = await fetch(new Request('https://suomi.inthenhl.com/?player=1'), env);
  assert.equal(redirect.status, 308);
});
test('preview is noindex, production sitemap uses current host', async () => {
  const fetch = createHandler(countries);
  assert.match(await (await fetch(new Request('https://preview.workers.dev/robots.txt'), {})).text(), /Disallow: \//);
  assert.match(await (await fetch(new Request('https://finns.inthenhl.com/sitemap.xml'), {})).text(), /https:\/\/finns\.inthenhl\.com\//);
  assert.equal((await fetch(new Request('https://inthenhl.com/', { method: 'POST' }), {})).status, 405);
});

 test('Swedish subsite selects Swedish HTML and canonical', async () => {
  const fetch = createHandler(countries);
  const response = await fetch(new Request('https://Swedes.InTheNHL.com/?country=all'), {
    ASSETS: { fetch: async request => new Response(new URL(request.url).pathname) },
  });
  assert.equal(await response.text(), '/country-pages/swedes.html');
  assert.equal(response.headers.get('Link'), '<https://swedes.inthenhl.com/>; rel="canonical"');
 });

test('About resolves static HTML on root and country domains', async () => {
  const fetch = createHandler(countries);
  for (const host of ['inthenhl.com', 'finns.inthenhl.com']) {
    const response = await fetch(new Request(`https://${host}/about/`), {
      ASSETS: { fetch: async request => new Response(new URL(request.url).pathname) },
    });
    assert.equal(await response.text(), '/about/index.html');
    assert.equal(response.headers.get('Link'), '<https://inthenhl.com/about/>; rel="canonical"');
  }
});

test('public demo routes to its own shell without changing root or country pages', async () => {
  const fetch = createHandler(countries);
  const env = {ASSETS: {fetch: async request => new Response(new URL(request.url).pathname)}};
  for (const path of ['/demo', '/demo/', '/demo/index.html']) {
    const response = await fetch(new Request('https://inthenhl.com'+path+'?projection=arctic'), env);
    assert.equal(await response.text(), '/demo/index.html');
    assert.equal(response.headers.get('X-Robots-Tag'), 'noindex, nofollow');
    assert.equal(response.headers.get('Link'), '<https://inthenhl.com/demo>; rel="canonical"');
  }
  assert.equal(await (await fetch(new Request('https://inthenhl.com/?projection=arctic'), env)).text(), '/index.html');
  assert.equal(await (await fetch(new Request('https://finns.inthenhl.com/'), env)).text(), '/country-pages/finns.html');
});


test('journey routes preserve player on redirects and serve a noindex shell on every host', async () => {
  const fetch = createHandler(countries);
  const paths = [];
  const env = {ASSETS: {fetch: async request => { paths.push(new URL(request.url).pathname); return new Response('journey'); }}};
  for (const host of ['inthenhl.com', 'finns.inthenhl.com', 'swedes.inthenhl.com', 'preview.workers.dev']) {
    const redirect = await fetch(new Request('https://' + host + '/journey?player=123'), env);
    assert.equal(redirect.status, 308);
    assert.equal(redirect.headers.get('Location'), 'https://' + host + '/journey/?player=123');
    for (const path of ['/journey/', '/journey/index.html']) {
      const response = await fetch(new Request('https://' + host + path + '?player=123'), env);
      assert.equal(paths.at(-1), '/journey/index.html');
      assert.equal(response.headers.get('X-Robots-Tag'), 'noindex, nofollow');
      assert.equal(response.headers.get('Link'), '<https://inthenhl.com/journey/>; rel="canonical"');
    }
  }
  const alias = await fetch(new Request('https://suomi.inthenhl.com/journey?player=123'), env);
  assert.equal(alias.headers.get('Location'), 'https://finns.inthenhl.com/journey?player=123');
});
