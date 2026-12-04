import { getSourceList } from '$lib/server/sources';
import { SITE } from '$lib/seo';

// Built from the in-memory registry per request: no scraping, a few microseconds of CPU.
// Prerender is not possible here (adapter needs workerd for the platform proxy, broken on musl).

export function GET() {
	const paths = ['/', '/sources', ...getSourceList().map((s) => `/?source=${s.id}`)];
	const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${paths.map((p) => `\t<url><loc>${SITE}${p.replace(/&/g, '&amp;')}</loc></url>`).join('\n')}
</urlset>
`;
	return new Response(body, {
		headers: {
			'content-type': 'application/xml',
			'cache-control': 'public, max-age=3600'
		}
	});
}
