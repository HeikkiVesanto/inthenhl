import { readFile, writeFile, mkdir } from 'node:fs/promises';
const dataset = JSON.parse(await readFile('public/data/dataset.json', 'utf8'));
if (dataset.schemaVersion !== 1 || !dataset.players?.length || dataset.teams?.length !== 32) throw new Error('A complete validated dataset is required before building.');
const countries = dataset.countries.filter(c => /^[a-z][a-z0-9-]*$/.test(c.slug));
const template = await readFile('dist/index.html', 'utf8');
const escape = text => String(text).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function sharing(html) {
  const title = html.match(/<title>(.*?)<\/title>/s)?.[1];
  const description = html.match(/<meta\s+name="description"\s+content="([^"]*)"/)?.[1];
  const url = html.match(/<link\s+rel="canonical"\s+href="([^"]*)"/)?.[1];
  if (!title || !description || !url) throw new Error('Social preview requires page title, description and canonical URL.');
  return html.replace('</head>', `
    <meta property="og:type" content="website"/>
    <meta property="og:site_name" content="In The NHL"/>
    <meta property="og:title" content="${title}"/>
    <meta property="og:description" content="${description}"/>
    <meta property="og:url" content="${url}"/>
    <meta property="og:image" content="https://inthenhl.com/social/inthenhl-preview.png"/>
    <meta property="og:image:type" content="image/png"/>
    <meta property="og:image:width" content="1505"/>
    <meta property="og:image:height" content="841"/>
    <meta property="og:image:alt" content="Finns In The NHL map showing Finnish player birthplaces linked to their NHL teams."/>
    <meta name="twitter:card" content="summary_large_image"/>
    <meta name="twitter:title" content="${title}"/>
    <meta name="twitter:description" content="${description}"/>
    <meta name="twitter:image" content="https://inthenhl.com/social/inthenhl-preview.png"/>
    <meta name="twitter:image:alt" content="Finns In The NHL map showing Finnish player birthplaces linked to their NHL teams."/>
  </head>`);
}
function render(country) {
  const players = country ? dataset.players.filter(p => p.nationality === country.code) : dataset.players;
  const title = country ? `${country.label} in the NHL | InTheNHL` : 'International players in the NHL | InTheNHL';
  const description = `${country ? `${country.label} in the NHL: explore ${players.length} players` : `Explore ${players.length} international NHL players`}, their team arenas, birthplaces and connections. Includes injured players where known; nationality and roster coverage notes available.`;
  const canonical = country ? `https://${country.slug}.inthenhl.com/` : 'https://inthenhl.com/';
  const content = `<main><h1>${escape(title)}</h1><p>${escape(description)}</p><p>Roster snapshot: ${escape(dataset.updatedAt)}. Birthplaces are not necessarily hometowns. Sporting nationality uses birth country where unverified.</p><ul>${players.map(p => `<li>${escape(p.name)} · ${escape(p.team)} · ${escape(p.birthCity)}</li>`).join('')}</ul></main>`;
  const html = template.replace(/<title>.*?<\/title>/s, `<title>${escape(title)}</title>`)
    .replace(/<meta\s+name="description"\s+content="[^"]*"\s*\/?\s*>/, `<meta name="description" content="${escape(description)}"/>`)
    .replace(/<link\s+rel="canonical"\s+href="[^"]*"\s*\/?\s*>/, `<link rel="canonical" href="${canonical}"/>`)
    .replace(/<div id="root"><\/div>/, `<div id="root">${content}</div>`);
  if (!html.includes(`<title>${escape(title)}</title>`) ||
      !html.includes(`content="${escape(description)}"`) ||
      !html.includes(`href="${canonical}"`) || !html.includes(content)) {
    throw new Error('SEO template slots were not replaced; update the build renderer before publishing.');
  }
  return html;
}
await mkdir('dist/country-pages', { recursive: true });
await mkdir('edge', { recursive: true });
await writeFile('dist/index.html', sharing(render(null)));
for (const country of countries) await writeFile(`dist/country-pages/${country.slug}.html`, sharing(render(country)));
await writeFile('edge/countries.generated.json', JSON.stringify(countries.map(({code,slug}) => ({code,slug}))) + '\n');
console.log(`Built ${countries.length} nationality pages and international index.`);

const represented = new Set(dataset.players.filter(p => p.league === 'NHL').map(p => p.nationality));
const nationalSites = countries.filter(c => represented.has(c.code)).sort((a,b) => a.label.localeCompare(b.label));
const aboutContent = `<div class="app"><header class="header"><a class="wordmark" href="https://inthenhl.com/">In The NHL</a><a class="about-link" href="/">Back to the map</a></header><main class="about-page"><h1>About In The NHL</h1><p>A map of international NHL players: where they were born and the teams they play for. Rosters refresh weekly; injured players stay included where known.</p><p>An independent fan project, not affiliated with the NHL. Nationality and roster coverage can be incomplete. Player profiles include available NHL statistics and measurements, and the map includes provider credits.</p><p>Created by <a href="https://GISforThought.com/">GIS for Thought</a>.</p><h2>Explore the national sites</h2><ul class="national-sites">${nationalSites.map(c => `<li><a href="https://${c.slug}.inthenhl.com/">${escape(c.label)} In The NHL</a></li>`).join('')}</ul><p><a href="https://inthenhl.com/">All international players</a></p></main></div>`;
const about = template
  .replace(/<title>.*?<\/title>/s, '<title>About | In The NHL</title>')
  .replace(/<meta\s+name="description"\s+content="[^"]*"\s*\/?\s*>/, '<meta name="description" content="About In The NHL, an independent atlas of international hockey players. Explore every national site."/>')
  .replace(/<link\s+rel="canonical"\s+href="[^"]*"\s*\/?\s*>/, '<link rel="canonical" href="https://inthenhl.com/about/"/>')
  .replace(/<div id="root"><\/div>/, aboutContent)
  .replace(/<script\b[^>]*>.*?<\/script>/gs, '');
await mkdir('dist/about', {recursive:true});
await writeFile('dist/about/index.html', sharing(about));

const demo = template
  .replace(/<title>.*?<\/title>/s, '<title>Arctic map demo | In The NHL</title>')
  .replace(/<meta\s+name="description"\s+content="[^"]*"\s*\/?\s*>/, '<meta name="description" content="Public development demo of the Arctic map projection."/><meta name="robots" content="noindex, nofollow"/>')
  .replace(/<link\s+rel="canonical"\s+href="[^"]*"\s*\/?\s*>/, '<link rel="canonical" href="https://inthenhl.com/demo"/>');
await mkdir('dist/demo', {recursive:true});
await writeFile('dist/demo/index.html', sharing(demo));

// The journey is client-rendered from the player query, so keep it out of search indexes.
const journey = template
  .replace(/<title>.*?<\/title>/s, '<title>Player career journey | InTheNHL</title>')
  .replace(/<meta\s+name="description"\s+content="[^"]*"\s*\/?\s*>/, '<meta name="description" content="Explore a player career journey."/><meta name="robots" content="noindex, nofollow"/>')
  .replace(/<link\s+rel="canonical"\s+href="[^"]*"\s*\/?\s*>/, '<link rel="canonical" href="https://inthenhl.com/journey/"/>');
if (!journey.includes('<title>Player career journey | InTheNHL</title>') || !journey.includes('name="robots" content="noindex, nofollow"') || !journey.includes('href="https://inthenhl.com/journey/"')) throw new Error('Journey template slots were not replaced.');
await mkdir('dist/journey', {recursive:true});
await writeFile('dist/journey/index.html', sharing(journey));
