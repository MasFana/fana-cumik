/**
 * Komikapk chapter parsing must keep decimal chapters (52.1), suffixed ones (179-end)
 * and chapter 00, and must de-dupe a repeated link. Regression: tales-of-demons-and-gods
 * lists 998 chapters, the integer-only regex matched 539. Stubbed fetch, no network.
 */
import assert from 'node:assert/strict';
import { KomikapkSource } from '../src/lib/server/sources/impl/KomikapkSource';

const CHAPTER_HTML = [
	'<a href="/komik/x/kmapk/179-end"><div class="line-clamp-1">Chapter 179-end</div></a>',
	'<a href="/komik/x/kmapk/52.1"><div>Chapter 52.1</div></a>',
	'<a href="/komik/x/kmapk/1"><div>Chapter 1</div></a>',
	'<a href="/komik/x/kmapk/00"><div>Chapter 00</div></a>',
	'<a href="/komik/x/kmapk/1"><div>Chapter 1</div></a>'
].join('\n');

globalThis.fetch = (async () =>
	new Response(
		`<html><head><script type="application/ld+json">{"@type":"Book","name":"Test Series"}</script></head><body>${CHAPTER_HTML}</body></html>`,
		{ status: 200 }
	)) as typeof fetch;

const details = await new KomikapkSource().getMangaDetails('/komik/x');

assert.equal(details.chapters.length, 4, 'decimal, -end and 00 kept, duplicate link dropped');
assert.deepEqual(
	details.chapters.map((c) => c.id),
	['/komik/x/kmapk/179-end', '/komik/x/kmapk/52.1', '/komik/x/kmapk/1', '/komik/x/kmapk/00'],
	'ids newest first'
);
assert.deepEqual(
	details.chapters.map((c) => c.number),
	[179, 52.1, 1, 0],
	'numbers parsed from the link'
);
assert.equal(details.chapters[3].title, 'Chapter 00', 'title from the anchor text, not the number');
for (const c of details.chapters)
	assert.ok(!/<|>|&[a-z]+;/.test(c.title), `clean title: ${c.title}`);

console.log(
	'PASS komikapk: 5 links -> 4 chapters',
	details.chapters.map((c) => c.number).join(', ')
);
console.log('ALL PASS');
