export const finnishAliases = ['finnish', 'suomalaiset', 'suomi'];

export function aliasTarget(input) {
  const url = new URL(input);
  if (!finnishAliases.some(alias => url.hostname === `${alias}.inthenhl.com`)) return null;
  url.protocol = 'https:';
  url.hostname = 'finns.inthenhl.com';
  url.port = '';
  return url.href;
}

export function countryForHost(hostname, countries) {
  return countries.find(country => hostname === `${country.slug}.inthenhl.com`) ?? null;
}

export function createHandler(countries) {
  return async function fetch(request, env) {
    const url = new URL(request.url);
    const target = aliasTarget(url);
    if (target) return Response.redirect(target, 308);
    if (!['GET', 'HEAD'].includes(request.method)) return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
    const country = countryForHost(url.hostname, countries);
    const isProductionHost = url.hostname === 'inthenhl.com' || Boolean(country);
    const canonical = country ? `https://${country.slug}.inthenhl.com/` : 'https://inthenhl.com/';
    const headers = { 'Cache-Control': 'public, max-age=300', 'X-Content-Type-Options': 'nosniff' };
    if (!isProductionHost) headers['X-Robots-Tag'] = 'noindex, nofollow';
    if (url.pathname === '/robots.txt') {
      return new Response(request.method === 'HEAD' ? null : isProductionHost ? `User-agent: *\nAllow: /\nSitemap: ${canonical}sitemap.xml\n` : 'User-agent: *\nDisallow: /\n', { headers: { ...headers, 'Content-Type': 'text/plain; charset=utf-8' } });
    }
    if (url.pathname === '/sitemap.xml') {
      return new Response(request.method === 'HEAD' ? null : `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${canonical}</loc></url><url><loc>https://inthenhl.com/about/</loc></url></urlset>`, { headers: { ...headers, 'Content-Type': 'application/xml; charset=utf-8' } });
    }
    if (url.pathname === '/journey') {
      url.pathname = '/journey/';
      return Response.redirect(url.href, 308);
    }
    const isJourney = ['/journey/', '/journey/index.html'].includes(url.pathname);
    const isDemo = ["/demo", "/demo/", "/demo/index.html"].includes(url.pathname);
    const isAbout = ['/about', '/about/', '/about/index.html'].includes(url.pathname);
    if (isJourney || isDemo || isAbout || url.pathname === '/' || url.pathname === '/index.html') {
      url.pathname = isJourney ? '/journey/index.html' : isDemo ? '/demo/index.html' : isAbout ? '/about/index.html' : country ? `/country-pages/${country.slug}.html` : '/index.html';
      url.search = '';
      const asset = await env.ASSETS.fetch(new Request(url, request));
      const response = new Response(asset.body, asset);
      for (const [name, value] of Object.entries(headers)) response.headers.set(name, value);
      if (isProductionHost) response.headers.delete('X-Robots-Tag');
      if (isJourney || isDemo) response.headers.set('X-Robots-Tag', 'noindex, nofollow');
      response.headers.set('Link', `<${isJourney ? "https://inthenhl.com/journey/" : isDemo ? "https://inthenhl.com/demo" : isAbout ? "https://inthenhl.com/about/" : canonical}>; rel="canonical"`);
      return response;
    }
    return env.ASSETS.fetch(request);
  };
}
