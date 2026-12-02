#!/usr/bin/env node
// Counts what one visitor's browser really sends to the API when opening /map (V6 evidence).
// Two sessions against the same deployment, each opening /map twice, 5 s apart:
//   browser HTTP cache on        how the site behaves now (after #149 added Cache-Control)
//   browser HTTP cache disabled  every visit refetches everything, as before #149
// Also reports the wire size of the hashed static assets (gzip, #127) against their decoded size.
//
// Needs: npm i playwright-core (uses the installed Chrome). Read-only, one visitor.
// Usage: node loadtest/page-cache-sample.mjs <SiteUrl> > result.json
import http from 'node:http';
import { chromium } from 'playwright-core';

const SITE = (process.argv[2] || '').replace(/\/$/, '');
if (!SITE) {
  console.error('Usage: node loadtest/page-cache-sample.mjs <SiteUrl>');
  process.exit(1);
}

async function get(url, init, tries = 4) {
  for (let i = 1; ; i++) {
    try {
      return await fetch(url, init);
    } catch (e) {
      if (i >= tries) throw e;
      await new Promise((r) => setTimeout(r, 500 * i));
    }
  }
}

// Headless Chrome upgrades the S3 website endpoint to HTTPS, which S3 does not serve, so the
// static files are relayed through 127.0.0.1. API calls go straight from the browser to API Gateway.
const server = http.createServer(async (req, res) => {
  try {
    const up = await get(SITE + req.url);
    const type = up.headers.get('content-type') || 'application/octet-stream';
    res.writeHead(up.status === 404 && type.includes('html') ? 200 : up.status, { 'content-type': type });
    res.end(Buffer.from(await up.arrayBuffer()));
  } catch (e) {
    res.writeHead(502);
    res.end(String(e));
  }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

async function visit(page, label) {
  const seen = [];
  const onResponse = async (r) => {
    if (!r.url().includes('execute-api')) return;
    const u = new URL(r.url());
    const sizes = await r.request().sizes().catch(() => null);
    const wireBytes = sizes ? sizes.responseHeadersSize + sizes.responseBodySize : 0;
    // A response answered from the browser HTTP cache transfers nothing over the network.
    seen.push({ url: u.pathname.replace(/^\/Prod/, '') + u.search, status: r.status(), fromBrowserCache: wireBytes === 0, wireBytes });
  };
  page.on('response', onResponse);
  await page.goto(base + '/map', { waitUntil: 'networkidle', timeout: 90000 });
  await page.waitForSelector('input', { timeout: 30000 }); // the app really booted
  await page.waitForTimeout(4000);
  page.off('response', onResponse);
  const network = seen.filter((r) => !r.fromBrowserCache);
  return {
    run: label,
    apiResponses: seen.length,
    servedFromBrowserCache: seen.length - network.length,
    sentToApiGateway: network.length,
    wireBytes: network.reduce((a, r) => a + r.wireBytes, 0),
    detail: seen.map((r) => `${r.fromBrowserCache ? 'cache' : 'network'} ${r.status} ${r.url} ${r.fromBrowserCache ? 0 : r.wireBytes}B`),
  };
}

async function session(disableCache) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  if (disableCache) {
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  }
  const tag = disableCache ? 'browser cache disabled (before #149)' : 'browser cache on (after #149)';
  const first = await visit(page, `first open, ${tag}`);
  await page.goto('about:blank');
  await page.waitForTimeout(5000);
  const second = await visit(page, `reopen after 5 s, ${tag}`);
  await ctx.close();
  return [first, second];
}

const withCache = await session(false);
const withoutCache = await session(true);
await browser.close();
server.close();

// Static assets. fetch() decodes gzip transparently, so the body length is the decoded size and
// the Content-Length header is what S3 stores and sends on the wire.
const html = await (await get(SITE + '/')).text();
const entry = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+\.(?:js|css))"/g)].map((m) => m[1]);
const entryJs = await (await get(SITE + entry.find((p) => p.endsWith('.js')))).text();
const NAME = /([A-Za-z0-9_.]+-[A-Za-z0-9_-]{8}\.(?:js|glb))/g;
const lazy = [...new Set([...entryJs.matchAll(NAME)].map((m) => '/assets/' + m[1]))];
// The 3D model (.glb) is referenced from the lazy 3D chunk, so look one level deeper.
for (const chunk of [...lazy]) {
  const body = await (await get(SITE + chunk)).text();
  for (const m of body.matchAll(NAME)) if (m[1].endsWith('.glb') && !lazy.includes('/assets/' + m[1])) lazy.push('/assets/' + m[1]);
}
const assets = [];
for (const path of [...new Set([...entry, ...lazy])]) {
  const res = await get(SITE + path);
  if (!res.ok) continue;
  const decoded = Buffer.from(await res.arrayBuffer()).length;
  const wire = Number(res.headers.get('content-length')) || decoded;
  assets.push({
    path: path.replace(/-[A-Za-z0-9_-]{8}\./, '-<hash>.'),
    contentEncoding: res.headers.get('content-encoding'),
    cacheControl: res.headers.get('cache-control'),
    wireBytes: wire,
    decodedBytes: decoded,
  });
}

console.log(JSON.stringify({ measuredAt: new Date().toISOString(), site: SITE, apiCallsOnMapOpen: [...withCache, ...withoutCache], staticAssets: assets }, null, 2));
