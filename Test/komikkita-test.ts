import { KomikkitaSource } from '../src/lib/server/sources/impl/KomikkitaSource';

console.log('=== TEST START ===');

const s = new KomikkitaSource();
let fail = 0;
const ok = (cond: boolean, msg: string) => {
	const result = cond ? 'PASS' : 'FAIL';
	console.log(`${result} ${msg}`);
	if (!cond) fail++;
};

console.log('--- Test 1: getLatestManga ---');
const l1 = await s.getLatestManga(1);
const l2 = await s.getLatestManga(2);
console.log(`l1: ${l1.length}, l2: ${l2.length}`);
ok(l1.length > 5, `getLatestManga(1) -> ${l1.length} cards`);
ok(l2.length > 5, `getLatestManga(2) -> ${l2.length} cards`);
const l1ids = new Set(l1.map((m) => m.id));
ok(!l2.some((m) => l1ids.has(m.id)), 'latest page1/page2 disjoint');
ok(
	l1.every((m) => /^\d+$/.test(m.id)),
	'latest ids are category numbers'
);
ok(
	l1.every((m) => m.cover.startsWith('https://')),
	'latest covers absolute'
);
console.log('--- Test 1 done ---');

console.log('--- Test 2: searchManga ---');
const q = 'martial';
const found = await s.searchManga(q);
console.log(`found length: ${found.length}`);
ok(found.length > 0, `searchManga(${q}) -> ${found.length} cards`);
ok(
	found.some((m) => m.title.toLowerCase().includes(q)),
	`search(${q}) returns a title match`
);
ok((await s.searchManga('zzzznope')).length === 0, 'no-hit search -> empty');
console.log('--- Test 2 done ---');

console.log('--- Test 3: getMangaDetails ---');
const hit = found[0];
console.log(`hit: ${hit.id} - ${hit.title}`);
const d = await s.getMangaDetails(hit.id);
console.log(`details: ${d.title}, chapters: ${d.chapters.length}`);
ok(d.title === hit.title, `details title matches search: ${d.title}`);
ok(d.cover.startsWith('https://'), `details cover: ${d.cover.slice(0, 80)}`);
ok(d.chapters.length > 10, `details chapters: ${d.chapters.length}`);
ok(
	d.chapters.every((c) => c.id.startsWith(`/category/${hit.id}/`)),
	`chapter ids are /category/${hit.id}/<post-slug>`
);
ok(
	d.chapters.every((c, i, a) => i === 0 || a[i - 1].number >= c.number),
	'chapters sorted desc'
);
ok(
	d.chapters.every((c) => c.date === '' || !isNaN(Date.parse(c.date))),
	'chapter dates parseable'
);
console.log('--- Test 3 done ---');

console.log('--- Test 4: getChapterPages ---');
const free = d.chapters[d.chapters.length - 1];
console.log(`free chapter: ${free.id}`);
const pages = await s.getChapterPages(free.id);
console.log(`pages length: ${pages.length}`);
ok(pages.length > 0, `getChapterPages(${free.id}) -> ${pages.length} pages`);
ok(
	pages.every((p) => p.startsWith('https://komikkita1.b-cdn.net/')),
	'page urls from komikkita1.b-cdn.net'
);
ok(
	pages.every((p, i, a) => i === 0 || a[i - 1] !== p),
	'page urls unique'
);
console.log('--- Test 4 done ---');

console.log('--- Test 5: missing chapter ---');
console.log('Calling getChapterPages for missing chapter...');
const missing = await s.getChapterPages('/category/999999/missing-chapter');
console.log(`missing pages length: ${missing.length}`);
ok(missing.length === 0, 'missing chapter -> empty page list');
console.log('--- Test 5 done ---');

console.log('=== TEST END ===');
console.log(fail === 0 ? '\nALL PASS' : `\n${fail} FAILED`);
process.exit(fail === 0 ? 0 : 1);
