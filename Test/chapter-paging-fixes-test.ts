/**
 * Pagination fixes, stubbed fetch (no network):
 * - komikcast: page 1 says last_page, the rest goes out in parallel batches, order is kept.
 * - mangadex: the feed caps at 100 entries, so `total` drives the offset pages, and one
 *   chapter uploaded by several groups stays one row.
 * - asura: the site appends a version token to the series slug and ignores it on read, so a
 *   plain slug must still find the chapter links (it found none before the fix).
 *
 * Run:
 *   node_modules/.pnpm/node_modules/.bin/esbuild Test/chapter-paging-fixes-test.ts --bundle \
 *     --platform=node --format=esm --target=node20 --outfile=/tmp/paging-fixes.mjs --log-level=error
 *   node /tmp/paging-fixes.mjs
 */
import assert from 'node:assert/strict';
import { KomikcastSource } from '../src/lib/server/sources/impl/KomikcastSource';
import { MangadexSource } from '../src/lib/server/sources/impl/Mangadex';
import { AsuraSource } from '../src/lib/server/sources/impl/Asura';

const calls: string[] = [];
function stub(body: (url: string) => string) {
	calls.length = 0;
	globalThis.fetch = (async (input: any) => {
		const url = String(typeof input === 'string' ? input : input?.url);
		calls.push(url);
		return new Response(body(url), {
			status: 200,
			headers: { 'content-type': 'application/json' }
		});
	}) as typeof fetch;
}
const pageOf = (u: string) => Number(u.match(/[?&]page=(\d+)/)?.[1]);
const offsetOf = (u: string) => Number(u.match(/[?&]offset=(\d+)/)?.[1]);

// 1. Komikcast: 3 pages x 2 rows, fetched by the page count the first response announced.
{
	stub((url) => {
		const page = pageOf(url);
		return JSON.stringify({
			data: [{ chapter: `${page}9` }, { chapter: `${page}8` }],
			meta: { current_page: page, last_page: 3, total: 6, per_page: 2 }
		});
	});
	const source = new KomikcastSource() as unknown as {
		fetchChapters(slug: string): Promise<Array<{ chapter: string }>>;
	};
	const all = await source.fetchChapters('x');
	const pages = calls.map(pageOf).sort();
	assert.deepEqual(pages, [1, 2, 3], 'one request per page: ' + pages.join(','));
	assert.deepEqual(
		all.map((r) => r.chapter),
		['19', '18', '29', '28', '39', '38'],
		'page order kept: ' + all.map((r) => r.chapter).join(',')
	);
	console.log('PASS komikcast pages =', pages.length, 'rows =', all.length);
}

// 2. Mangadex: 250 entries behind a 100-entry cap, with group duplicates to drop.
{
	stub((url) => {
		if (!url.includes('/feed?')) {
			return JSON.stringify({
				data: {
					id: 'abc',
					attributes: { title: { en: 'X' }, description: {}, tags: [] },
					relationships: []
				}
			});
		}
		const offset = offsetOf(url);
		const data = [];
		for (let i = 0; i < 100 && offset + i < 250; i++) {
			const entry = offset + i;
			data.push({
				id: 'c' + entry,
				attributes: {
					// Two groups upload every chapter: two entries, one chapter number.
					chapter: String(125 - Math.floor(entry / 2)),
					title: null,
					publishAt: '2024-01-01T00:00:00Z'
				}
			});
		}
		return JSON.stringify({ data, total: 250, limit: 100, offset });
	});
	const details = await new MangadexSource().getMangaDetails('abc');
	const offsets = calls.filter((u) => u.includes('/feed?')).map(offsetOf);
	assert.deepEqual(offsets, [0, 100, 200], 'offsets from total: ' + offsets.join(','));
	assert.equal(details.chapters.length, 125, '250 entries, one row per chapter number');
	assert.deepEqual(
		details.chapters.slice(0, 3).map((c) => c.number),
		[125, 124, 123],
		'feed order kept (chapter desc)'
	);
	console.log(
		'PASS mangadex feed requests =',
		offsets.length,
		'chapters =',
		details.chapters.length
	);
}

// 3. Asura: hrefs carry a version token the requested id does not have.
{
	const html = `<!doctype html><html><body><h1>Unrivaled Spear Demon</h1>
<a href="/comics/unrivaled-spear-demon-ce13e3a9/chapter/2"><span class="font-medium">Chapter 2</span><span class="text-sm text-white/40">2 days ago</span></a>
<a href="/comics/unrivaled-spear-demon-ce13e3a9/chapter/1"><span class="font-medium">Chapter 1</span></a>
</body></html>`;
	stub(() => html);
	const details = await new AsuraSource().getMangaDetails('/comics/unrivaled-spear-demon');
	assert.deepEqual(
		details.chapters.map((c) => c.number),
		[2, 1],
		'token-prefixed links found: ' + JSON.stringify(details.chapters.map((c) => c.number))
	);
	assert.equal(details.chapters[0].id, '/comics/unrivaled-spear-demon-ce13e3a9/chapter/2');
	console.log('PASS asura plain slug -> chapters =', details.chapters.length);
}
