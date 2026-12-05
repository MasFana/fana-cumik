/**
 * fetchChapters must follow meta.last_page and stop on an empty batch.
 * Regression: martial-peak has 4640 chapters (10 API pages of 500); the old
 * loop stopped at page 4 and reported only 2000. Also covers the novel guard
 * and the search filter. Stubbed fetch, no network.
 */
import assert from 'node:assert/strict';
import { KomikcastSource } from '../src/lib/server/sources/impl/KomikcastSource';

const DETAIL_HTML =
	'<html><body><script type="application/ld+json">' +
	'{"@type":"BookSeries","name":"Martial Peak"}</script><h1>Martial Peak</h1></body></html>';

let counter = 0;

/** Stub the site: HTML for the detail page, one JSON batch per API page. */
function stub(batches: number[], lastPage: number | null) {
	const calls: number[] = [];
	globalThis.fetch = (async (input: string) => {
		const url = String(input);
		if (!url.includes('/api/v1/series/')) return new Response(DETAIL_HTML, { status: 200 });
		const page = Number(new URL(url).searchParams.get('page'));
		calls.push(page);
		const count = batches[page - 1] || 0;
		const data = Array.from({ length: count }, () => {
			const number = counter--;
			return {
				id: number,
				slug: `martial-peak-chapter-${number}-bahasa-indonesia`,
				number,
				number_label: `Chapter ${number}`,
				title: `Martial Peak Chapter ${number} Bahasa Indonesia`,
				published_at: '2026-01-01T00:00:00+00:00'
			};
		});
		const meta = lastPage === null ? undefined : { current_page: page, last_page: lastPage };
		return new Response(JSON.stringify({ data, meta }), { status: 200 });
	}) as typeof fetch;
	return calls;
}

async function chaptersFor(batches: number[], lastPage: number | null, total: number) {
	counter = total;
	const calls = stub(batches, lastPage);
	const details = await new KomikcastSource().getMangaDetails('/martial-peak/');
	return { chapters: details.chapters, calls };
}

// 1. Long series: 9 x 500 + 140 = 4640 rows over 10 pages.
{
	const long = [500, 500, 500, 500, 500, 500, 500, 500, 500, 140];
	const { chapters, calls } = await chaptersFor(long, 10, 4640);
	assert.equal(chapters.length, 4640, 'long series keeps every chapter');
	assert.equal(new Set(chapters.map((c) => c.id)).size, 4640, 'no duplicate chapter id');
	assert.equal(chapters[0].number, 4640, 'newest first');
	assert.equal(chapters[4639].number, 1, 'oldest last');
	assert.deepEqual(calls, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 'one request per page, no page 11');
	console.log('PASS 10 pages -> 4640 chapters, calls', calls.length);
}

// 2. Short series: one page only, no second request.
{
	const { chapters, calls } = await chaptersFor([180], 1, 180);
	assert.equal(chapters.length, 180);
	assert.deepEqual(calls, [1]);
	console.log('PASS last_page=1 -> 180 chapters, calls 1');
}

// 3. Missing meta.last_page: follow the empty batch, do not stop at page 1.
{
	const { chapters, calls } = await chaptersFor([500, 140, 0], null, 640);
	assert.equal(chapters.length, 640);
	assert.deepEqual(calls, [1, 2, 3]);
	console.log('PASS no meta -> 640 chapters, stops on empty batch');
}

// 4. last_page too high for the data: empty batch still stops the list. The announced
// range goes out as one parallel batch, so pages 3-5 are fetched before page 2 says stop.
{
	const { chapters, calls } = await chaptersFor([500, 0], 5, 500);
	assert.equal(chapters.length, 500, 'no rows invented after the empty page');
	assert.deepEqual(calls, [1, 2, 3, 4, 5], 'one batch of the announced range');
	console.log('PASS empty batch wins over last_page=5');
}

// 5. A novel series (title "Baca Novel ...") has chapters but no images: drop the chapters
// so the reader is never offered one that cannot load.
{
	globalThis.fetch = (async (input: string) => {
		const url = String(input);
		if (url.includes('/api/v1/series/martial-peak/chapters'))
			return new Response(
				JSON.stringify({
					data: [
						{
							id: 1,
							slug: 'martial-peak-chapter-5272-bahasa-indonesia',
							number: 5272,
							number_label: 'Chapter 5272',
							title: 'x',
							published_at: '2026-01-01T00:00:00+00:00'
						}
					],
					meta: { current_page: 1, last_page: 1, total: 1, per_page: 500 }
				}),
				{ status: 200 }
			);
		return new Response(
			'<html><head><title>Baca Novel Martial Peak Bahasa Indonesia | Komikcast</title></head>' +
				'<body><script type="application/ld+json">{"@type":"BookSeries","name":"Martial Peak"}</script></body></html>',
			{ status: 200 }
		);
	}) as typeof fetch;
	const novel = await new KomikcastSource().getMangaDetails('/martial-peak/');
	assert.equal(novel.title, 'Martial Peak', 'metadata still there');
	assert.equal(novel.chapters.length, 0, 'a novel gets no chapters');
	console.log('PASS novel series -> 0 chapters');
}
// 6. Search drops the novel hits and keeps the comics, and keeps a card it cannot check.
{
	const card = (slug: string, title: string) =>
		`<a href="https://komikcast.top/${slug}" class="card card-hover overflow-hidden">` +
		`<div><img src="https://komikcast.top/storage/posters/${slug}-poster.jpg" alt="${title}"></div>` +
		`<div><h3>${title}</h3></div></a>`;
	globalThis.fetch = (async (input: string) => {
		const url = String(input);
		if (url.includes('/search'))
			return new Response(
				card('martial-peak', 'Martial Peak') +
					card('one-piece', 'One Piece') +
					card('broken-check', 'Broken Check'),
				{ status: 200 }
			);
		if (url.includes('/api/v1/series/broken-check')) return new Response('nope', { status: 500 });
		const format = url.includes('/api/v1/series/martial-peak') ? 'novel' : 'comic';
		return new Response(JSON.stringify({ data: { type: format, format } }), { status: 200 });
	}) as typeof fetch;
	const hits = (await new KomikcastSource().searchManga('martial peak')).map((m) => m.id);
	assert.deepEqual(hits, ['/one-piece/', '/broken-check/'], 'novel dropped, unchecked card kept');
	console.log('PASS search keeps comics only ->', hits.join(' '));
}
console.log('ALL PASS');
