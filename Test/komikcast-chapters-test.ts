/**
 * fetchChapters must follow meta.last_page and stop on an empty batch.
 * Regression: martial-peak has 4640 chapters (10 API pages of 500); the old
 * loop stopped at page 4 and reported only 2000. Stubbed fetch, no network.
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

console.log('ALL PASS');
