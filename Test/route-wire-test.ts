/**
 * Route wiring: the sitemap and the sources page must stay in step with the
 * source registry (every source listed, every loc openable, no duplicate or
 * off-domain URL).
 *
 * node_modules/.pnpm/node_modules/.bin/esbuild Test/route-wire-test.ts --bundle --platform=node --format=esm --target=node20 --alias:\$lib=./src/lib --outfile=/tmp/route-wire.mjs --log-level=error && node /tmp/route-wire.mjs
 */
import assert from 'node:assert/strict';
import { GET } from '../src/routes/sitemap.xml/+server';
import { load } from '../src/routes/sources/+page.server';
import { getSourceList } from '../src/lib/server/sources';
import { SITE } from '../src/lib/seo';

const res = GET();
assert.equal(res.status, 200, 'sitemap status');
assert.match(res.headers.get('content-type') || '', /xml/, 'sitemap content-type');
const xml = await res.text();
assert.ok(!/<html/i.test(xml), 'sitemap served HTML');
assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'), 'sitemap XML declaration');
assert.ok(xml.trim().endsWith('</urlset>'), 'sitemap urlset not closed');

const locs = [...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => m[1]);
assert.equal(locs.length, new Set(locs).size, `duplicate loc: ${locs}`);
for (const l of locs)
	assert.ok(l.startsWith(`${SITE}/`) || l === `${SITE}/`, `loc off-domain: ${l}`);
for (const s of getSourceList())
	assert.ok(locs.includes(`${SITE}/?source=${s.id}`), `sitemap misses ${s.id}`);

const data = await load({ setHeaders: () => {} } as never);
assert.equal(data.sources.length, getSourceList().length, 'sources page count');
for (const s of data.sources)
	assert.ok(s.name && /^https?:\/\/\S+$/.test(s.baseUrl), `bad row: ${JSON.stringify(s)}`);

console.log(`PASS route-wire: ${locs.length} locs, ${data.sources.length} sources, SITE=${SITE}`);
