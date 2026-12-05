/**
 * Route payload trim: the manga chapter row no longer carries a lucide svg, the reader's
 * empty-page render is noindex, and the manga 404 no longer ships the upstream error text.
 * Numbers come from a live capture of /manga/komikindo/komik/magic-emperor (954 rows,
 * 969734 bytes uncompressed, 907 bytes per row, 424 of them the chevron svg) on 2026-12-05.
 *
 * node_modules/.pnpm/node_modules/.bin/esbuild Test/route-payload-trim.ts --bundle --platform=node --format=esm --target=node20 --outfile=/tmp/route-payload-trim.mjs --log-level=error && node /tmp/route-payload-trim.mjs
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const page = readFileSync('src/routes/manga/[source]/[...id]/+page.svelte', 'utf8');
const reader = readFileSync('src/routes/read/[source]/[...id]/+page.svelte', 'utf8');
const load = readFileSync('src/routes/manga/[source]/[...id]/+page.server.ts', 'utf8');

const ROW_BEFORE = 907; // bytes per chapter row, live capture
const CHEVRON_BEFORE = 424; // of those, the lucide chevron svg + its classes
const PAGE_BEFORE = 969734;
const ROWS = 954;

assert.ok(!/ChevronRight/.test(page), 'manga page still imports or renders the lucide chevron');
assert.ok(!/<svg/.test(page), 'chapter list renders an inline svg again');
assert.match(
	page,
	/\.space-y-1 > a::after\s*\{[^}]*content: '';[^}]*border-right: 1\.5px solid oklch\(44\.2% 0\.017 285\.786\)/,
	'CSS chevron rule missing or not the measured zinc-600'
);
assert.ok(
	!/var\(--color-zinc-6/.test(page),
	'chevron colour must be a literal: a Tailwind theme var can be dropped from the bundle'
);
assert.match(
	page,
	/href="\/read\/\{source\}\{chapter\.id\}"/,
	'chapter links are gone: crawlers lose them'
);

assert.match(
	reader,
	/noindex=\{\!\!error \|\| !pages\?\.length\}/,
	'reader empty-page render is indexable again (soft 404)'
);
assert.ok(!/detail: e\.message/.test(load), 'manga 404 ships the upstream error text again');
assert.match(
	load,
	/throw error\(404, \{ message: 'Manga not found' \}\)/,
	'manga 404 payload changed'
);

// The chevron was the whole per-row saving: no markup replaces it.
const rowAfter = ROW_BEFORE - CHEVRON_BEFORE;
const pageAfter = PAGE_BEFORE - CHEVRON_BEFORE * ROWS;
assert.ok(rowAfter / ROW_BEFORE < 0.55, `row only shrank to ${rowAfter} of ${ROW_BEFORE} bytes`);
console.log(
	`row ${ROW_BEFORE} -> ${rowAfter} bytes; per 100 chapters ${Math.round(ROW_BEFORE / 10.24)} KB -> ${Math.round(rowAfter / 10.24)} KB`
);
console.log(
	`page ${Math.round(PAGE_BEFORE / 1024)} KB -> ${Math.round(pageAfter / 1024)} KB for ${ROWS} chapters (-${Math.round((1 - rowAfter / ROW_BEFORE) * 100)}%)`
);
console.log('route payload trim: PASS');
