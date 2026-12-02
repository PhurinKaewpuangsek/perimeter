#!/usr/bin/env node
// Single-client latency sample for the public read path (V6 evidence).
// NOT a load test: one request at a time with a pause between requests, read-only GETs.
// It compares the same deployed endpoint with the Lambda in-memory cache bypassed
// (?fresh=1 -> DynamoDB read on every call, the behaviour before #149) and with the
// cache in use (the behaviour after #149).
//
// Usage: node loadtest/latency-sample.mjs <ApiUrl> [samples=40] [gapMs=250] > result.json
import { gunzipSync } from 'node:zlib';

const API = (process.argv[2] || process.env.API_BASE || '').replace(/\/$/, '');
const N = Number(process.argv[3] || 40);
const GAP = Number(process.argv[4] || 250);
if (!API) {
  console.error('Usage: node loadtest/latency-sample.mjs <ApiUrl> [samples] [gapMs]');
  process.exit(1);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pct = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];

async function timeOne(url) {
  const t0 = performance.now();
  const res = await fetch(url, { headers: { 'accept-encoding': 'gzip' }, cache: 'no-store' });
  const buf = Buffer.from(await res.arrayBuffer());
  const ms = performance.now() - t0;
  return { ms, status: res.status, decodedBytes: buf.length, cacheControl: res.headers.get('cache-control') };
}

async function sample(name, url) {
  await timeOne(url); // warm-up request, not counted (absorbs a possible cold start)
  const rows = [];
  for (let i = 0; i < N; i++) {
    rows.push(await timeOne(url));
    await sleep(GAP);
  }
  const ms = rows.map((r) => r.ms).sort((a, b) => a - b);
  const round = (x) => Math.round(x * 10) / 10;
  return {
    name,
    url: url.replace(API, '<ApiUrl>'),
    samples: N,
    errors: rows.filter((r) => r.status !== 200).length,
    min: round(ms[0]),
    p50: round(pct(ms, 50)),
    p95: round(pct(ms, 95)),
    max: round(ms[ms.length - 1]),
    mean: round(ms.reduce((a, b) => a + b, 0) / ms.length),
    decodedBytes: rows[0].decodedBytes,
    cacheControl: rows[0].cacheControl,
    rawMs: rows.map((r) => round(r.ms)),
  };
}

// Wire size of a gzip response (fetch hides content-length after decoding, so ask for identity too).
async function wireSize(url) {
  const gz = await fetch(url, { headers: { 'accept-encoding': 'gzip' } });
  const len = gz.headers.get('content-length');
  return len ? Number(len) : null;
}

const locations = await (await fetch(`${API}/api/locations`)).json();
const rooms = (locations.records || []).filter((x) => x.location_kind === 'room');
const floor1 = rooms.filter((x) => x.floor === 1).map((x) => x.location_id);
const floor2 = rooms.filter((x) => x.floor === 2).map((x) => x.location_id);
const routeSame = `${API}/api/route?from=${encodeURIComponent(floor1[0])}&to=${encodeURIComponent(floor1[floor1.length - 1])}`;
const routeCross = `${API}/api/route?from=${encodeURIComponent(floor1[0])}&to=${encodeURIComponent(floor2[0])}`;

const results = [];
results.push(await sample('locations / cache bypassed (before)', `${API}/api/locations?fresh=1`));
results.push(await sample('locations / cached (after)', `${API}/api/locations`));
results.push(await sample('schedules / cache bypassed (before)', `${API}/api/schedules?fresh=1`));
results.push(await sample('schedules / cached (after)', `${API}/api/schedules`));
results.push(await sample('graph / cached', `${API}/api/graph`));
results.push(await sample('route same floor / cached topology', routeSame));
results.push(await sample('route cross floor / cached topology', routeCross));

console.log(
  JSON.stringify(
    {
      measuredAt: new Date().toISOString(),
      method: `single client, sequential, ${N} samples per row after 1 warm-up, ${GAP} ms gap, Node ${process.version} fetch, gzip`,
      api: API.replace(/https:\/\/[a-z0-9]+\./, 'https://<api-id>.'),
      records: { locations: (locations.records || []).length },
      wireBytesGzip: {
        locations: await wireSize(`${API}/api/locations`),
        schedules: await wireSize(`${API}/api/schedules`),
        graph: await wireSize(`${API}/api/graph`),
      },
      results,
    },
    null,
    2,
  ),
);
void gunzipSync;
