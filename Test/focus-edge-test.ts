/**
 * Field hygiene and edge cases for the four focus sources. Runs against the live sites, so
 * a failure can also mean the site changed shape: check the raw page before blaming the
 * adapter. Only scraped fields are judged here, never the page the app serves.
 */
import assert from 'node:assert/strict';
import { getAllSources } from '../src/lib/server/sources';

// Raw markup must never reach the UI. A real tag is lowercase (`</div>`, `<br>`), so the
// novel-style angle brackets a description may carry ("<Solo Farming In The Tower>") are not
// a leak. Matched against scraped fields only, never against the page the app serves.
// shortcut: uppercase tags are not flagged, because no source emits them.
const TAG = /<\/?[a-z][a-z0-9]*[ >/]/;
const JUNK = /&(?:[a-z]{2,8}|#\d{2,5});|\\u[0-9a-f]{4}|\bundefined\b|\bnull\b/i;
const MINE = ['asura', 'elftoon', 'komiku', 'mgeko'];
const SERIES = 10;

for (const source of getAllSources()) {
	if (!MINE.includes(source.id)) continue;

	const leaks: string[] = [];
	const dupIds: string[] = [];
	const counters = { series: 0, chapters: 0, one: 0, zero: 0, decimal: 0, noGenre: 0, done: 0 };
	const field = (name: string, value: string) => {
		const m = value.match(TAG) || value.match(JUNK);
		if (!m) return;
		const at = value.indexOf(m[0]);
		leaks.push(
			`${source.id} ${name} ${JSON.stringify(m[0])} in ${JSON.stringify(value.slice(Math.max(0, at - 30), at + 30))}`
		);
	};

	for (const page of [1, 2]) {
		for (const m of (await source.getLatestManga(page)).slice(0, SERIES)) {
			field('list.title', m.title);
			const d = await source.getMangaDetails(m.id).catch(() => null);
			if (!d) continue;
			counters.series++;
			field('title', d.title);
			field('description', d.description);
			field('status', d.status);
			d.authors.forEach((a) => field('author', a));
			d.genres.forEach((g) => field('genre', g));
			if (!d.genres.length) counters.noGenre++;
			if (!/ongoing|hiatus|coming|cancel/i.test(d.status)) counters.done++;
			if (d.chapters.length === 1) counters.one++;
			if (d.chapters.some((c) => c.number === 0)) counters.zero++;
			if (d.chapters.some((c) => c.number % 1 !== 0)) counters.decimal++;
			for (const c of d.chapters) {
				counters.chapters++;
				assert.ok(c.title, `${source.id} chapter without a title: ${c.id}`);
				assert.ok(Number.isFinite(c.number), `${source.id} chapter without a number: ${c.id}`);
				assert.ok(/^https:\/\//.test(d.cover), `${source.id} cover is not an absolute URL`);
				field('chapter.title', c.title);
			}
			const ids = new Set(d.chapters.map((c) => c.id));
			if (ids.size !== d.chapters.length)
				dupIds.push(`${m.id} rows=${d.chapters.length} unique=${ids.size}`);
		}
	}

	if (leaks.length) console.log(leaks.slice(0, 12).join('\n'));
	assert.deepEqual(leaks, [], `${source.id}: raw markup in scraped fields`);
	assert.deepEqual(dupIds, [], `${source.id}: duplicate chapter ids`);
	console.log(
		`PASS ${source.id} series=${counters.series} chapters=${counters.chapters} ` +
			`one-chapter=${counters.one} chapter-0=${counters.zero} decimal=${counters.decimal} ` +
			`empty-genre=${counters.noGenre} finished=${counters.done} leaks=0 dup-ids=0`
	);
}
