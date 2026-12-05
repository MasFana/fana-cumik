/**
 * One date label per source: every chapter date must read as the app's own label
 * ("3 weeks ago", "today", "just now"), never as the site's raw text.
 */
import { getAllSources } from '../src/lib/server/sources';
import { ago } from '../src/lib/server/chapter-date';

const LABEL = /^(just now|today|\d+ (minute|hour|day|week|month|year)s? (ago|from now))$/;
const RAW_SITE_TEXT =
	/last week|\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\w* \d{1,2}, \d{4}/;
const SERIES = 4;
let fail = 0;
const ok = (cond: boolean, msg: string) => {
	if (!cond) fail++;
	console.log(`${cond ? 'PASS' : 'FAIL'} ${msg}`);
};

for (const source of getAllSources()) {
	if (!['asura', 'elftoon', 'komiku', 'mgeko'].includes(source.id)) continue;
	let chapters = 0;
	let undated = 0;
	let foreign = 0;
	let raw = 0;
	for (const page of [1, 2, 3]) {
		const list = await source.getLatestManga(page);
		for (const m of list.slice(0, SERIES)) {
			const d = await source.getMangaDetails(m.id).catch(() => null);
			if (!d) continue;
			for (const c of d.chapters) {
				chapters++;
				if (!c.date) undated++;
				else if (!LABEL.test(ago(c.date))) foreign++;
				if (RAW_SITE_TEXT.test(c.date || '')) raw++;
			}
		}
	}
	ok(
		foreign === 0,
		`${source.id} every chapter dates as an app label (chapters=${chapters} undated=${undated} not-a-label=${foreign})`
	);
	ok(raw === 0, `${source.id} no site-shaped date text left (rawText=${raw})`);
}
console.log(fail === 0 ? 'ALL PASS' : `FAILURES ${fail}`);
process.exitCode = fail === 0 ? 0 : 1;
