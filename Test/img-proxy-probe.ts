/**
 * Does each source's image host really need /api/proxy?
 *
 * For one cover and one chapter page per source, compares three fetches:
 *   direct    - no Referer (what an <img> sends with referrerpolicy=no-referrer)
 *   from site - Referer https://fmo.qzz.io/ (what an <img> sends by default)
 *   via proxy - Referer <source baseUrl> (what /api/proxy sends today)
 *
 * Run: node_modules/.pnpm/node_modules/.bin/esbuild --bundle --platform=node --format=esm \
 *        --target=node20 Test/img-proxy-probe.ts --outfile=/tmp/ipp.mjs && node /tmp/ipp.mjs
 */
import { getAllSources } from '../src/lib/server/sources';
import type { IMangaSource } from '../src/lib/server/sources/types';

const UA =
	'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36';

async function probe(url: string, referer: string): Promise<string> {
	try {
		const res = await fetch(url, {
			headers: {
				'User-Agent': UA,
				Accept: 'image/*,*/*;q=0.8',
				...(referer ? { Referer: referer } : {})
			},
			signal: AbortSignal.timeout(20000)
		});
		const type = res.headers.get('content-type') || '';
		return `${res.status} ${type.split(';')[0]}${type.startsWith('image/') ? '' : ' NOT-IMG'}`;
	} catch (e) {
		return `ERR ${(e as Error).message.slice(0, 30)}`;
	}
}

async function sample(source: IMangaSource) {
	const out: { role: string; url: string; host: string }[] = [];
	const latest = await source.getLatestManga(1);
	if (!latest.length) return out;
	if (latest[0].cover)
		out.push({ role: 'cover', url: latest[0].cover, host: new URL(latest[0].cover).host });
	const details = await source.getMangaDetails(latest[0].id);
	const chapter = details.chapters[0];
	if (!chapter) return out;
	const pages = await source.getChapterPages(chapter.id);
	if (pages[0]) out.push({ role: 'page', url: pages[0], host: new URL(pages[0]).host });
	return out;
}

const results: {
	source: string;
	role: string;
	host: string;
	direct: string;
	site: string;
	proxy: string;
}[] = [];
for (const source of getAllSources()) {
	try {
		for (const s of await sample(source)) {
			results.push({
				source: source.id,
				role: s.role,
				host: s.host,
				direct: await probe(s.url, ''),
				site: await probe(s.url, 'https://fmo.qzz.io/'),
				proxy: await probe(s.url, source.baseUrl)
			});
		}
	} catch (e) {
		results.push({
			source: source.id,
			role: '-',
			host: '-',
			direct: 'ERR',
			site: (e as Error).message.slice(0, 40),
			proxy: '-'
		});
	}
}

const w = (s: string, n: number) => s.padEnd(n).slice(0, n);
console.log(
	w('source', 12),
	w('role', 6),
	w('host', 30),
	w('direct', 16),
	w('from site', 16),
	'via proxy'
);
for (const r of results) {
	console.log(
		w(r.source, 12),
		w(r.role, 6),
		w(r.host, 30),
		w(r.direct, 16),
		w(r.site, 16),
		r.proxy
	);
}
// One line per host, so the proxy allowlist can be cut down in one read.
const byHost = new Map<string, string[]>();
for (const r of results) {
	if (!byHost.has(r.host)) byHost.set(r.host, []);
	byHost.get(r.host)!.push(`${r.site}${r.site.startsWith('200') ? '' : ` (direct ${r.direct})`}`);
}
console.log('\nhost -> from site');
for (const [host, vals] of byHost) console.log(w(host, 34), [...new Set(vals)].join(' | '));
