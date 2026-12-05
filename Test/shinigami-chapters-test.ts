/**
 * The chapter list must hold every chapter the site's series page counts.
 * The site loads the same API 100 rows per call; this test walks the API with a
 * different page size, so a paging or guard mistake in the adapter shows up as a
 * missing or wrong row. Martial Peak is the case that a 20-page guard truncated.
 */
import { ShinigamiSource } from '../src/lib/server/sources/impl/ShinigamiSource';

const UA =
	'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36';
const SERIES = '3c495f42-03d3-4264-948d-4b0d0c093f6a'; // Martial Peak, 3862 chapters
const PAGE = 250;
const LEAK = /<[a-z/][^>]{0,80}>|&(?:[a-z]{2,8}|#\d{2,5});|\\(?:[sSdDwW]|\/)/;

const source = new ShinigamiSource();
let fail = 0;
const ok = (cond: boolean, msg: string) => {
	if (!cond) fail++;
	console.log(`${cond ? 'PASS' : 'FAIL'} ${msg}`);
};

interface Row {
	chapter_id: string;
	chapter_number: number;
	release_date?: string;
}

const rows: Row[] = [];
let cursor = '';
for (let guard = 0; guard < 80; guard++) {
	const url = `${source.baseUrl}/chapter/${SERIES}/list?limit=${PAGE}&sort_by=chapter_number${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
	const page = await (
		await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } })
	).json();
	rows.push(...(page.data || []));
	if (!page.meta?.has_next || !page.meta.next_cursor) break;
	cursor = page.meta.next_cursor;
}

const chapters = (await source.getMangaDetails(`/manga/${SERIES}`)).chapters;
const api = new Map(rows.map((r) => [r.chapter_id, r]));
const row = (id: string) => api.get(id.split('/').pop() || '');

console.log(`API rows=${rows.length} adapter chapters=${chapters.length}`);
ok(chapters.length === rows.length, 'chapter count equals the API list');
ok(chapters.length > 2000, `past the old 2000-chapter guard (${chapters.length})`);
ok(chapters.length === new Set(chapters.map((c) => c.id)).size, 'no duplicate chapter id');
ok(
	chapters.every((c) => row(c.id)),
	'every chapter id comes from the API'
);
ok(
	chapters.filter((c) => row(c.id)?.chapter_number !== c.number).length === 0,
	'chapter numbers match the API'
);
ok(
	chapters.filter((c) => (row(c.id)?.release_date || '') !== c.date).length === 0,
	'chapter dates match the API'
);
ok(
	chapters.every((c) => !!c.date && !Number.isNaN(Date.parse(c.date))),
	'every chapter date parses'
);
ok(
	chapters.filter((c) => LEAK.test(c.title)).length === 0,
	'no HTML or regex artifact in chapter titles'
);

// The reader page uses the same detail call: image names must all come through.
for (const r of rows.slice(0, 3)) {
	const detail = await (
		await fetch(`${source.baseUrl}/chapter/detail/${r.chapter_id}`, {
			headers: { 'User-Agent': UA, Accept: 'application/json' }
		})
	).json();
	const pages = await source.getChapterPages(`/chapter/${r.chapter_id}`);
	ok(
		pages.length === (detail.data?.chapter?.data?.length ?? -1),
		`chapter ${r.chapter_number}: ${pages.length} pages`
	);
}

console.log(fail ? `\n${fail} FAILED` : '\nALL PASS');
if (fail) process.exit(1);
