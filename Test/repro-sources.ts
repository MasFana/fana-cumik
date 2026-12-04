/** Repro the audit findings for four sources, with ids printed. */
import { getAllSources } from '../src/lib/server/sources';

const RELAY = 'https://cloudflare-relay.fanaapi425.workers.dev';
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: any, init: any = {}) => {
	const url = typeof input === 'string' ? input : input.url;
	try {
		const res = await realFetch(input, { ...init, signal: AbortSignal.timeout(20000) });
		if (res.ok) return res;
	} catch {
		/* relay */
	}
	return realFetch(RELAY, {
		method: 'GET',
		headers: { ...(init.headers || {}), 'x-relay-target': url },
		signal: AbortSignal.timeout(30000)
	});
}) as typeof fetch;

const only = process.argv.slice(2);
for (const source of getAllSources()) {
	if (only.length && !only.includes(source.id)) continue;
	console.log(`\n##### ${source.id}`);
	const latest = await source.getLatestManga(1);
	for (const m of latest.slice(0, 3)) {
		const det = await source.getMangaDetails(m.id);
		const last = det.chapters[det.chapters.length - 1];
		const pages = last ? await source.getChapterPages(last.id) : [];
		console.log(
			`- ${m.id} cover=${m.cover ? m.cover.slice(0, 70) : 'EMPTY'} | title=${m.title.slice(0, 40)}`
		);
		console.log(
			`  chapters=${det.chapters.length} first=${det.chapters[0]?.number}/${JSON.stringify(det.chapters[0]?.title?.slice(0, 50))} last=${last?.number} pages=${pages.length}`
		);
		if (last && !pages.length) console.log(`  no-pages chapter: ${last.id}`);
	}
}
