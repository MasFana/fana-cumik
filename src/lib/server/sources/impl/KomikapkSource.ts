import { BaseSource } from '../BaseSource';
import type { Manga, MangaDetails, Chapter } from '../types';

/**
 * Komikapk Adapter (komikapk.app)
 * Indonesian manga site. Server-rendered HTML (SvelteKit SSR).
 * - Latest: JSON-LD in <script type="application/ld+json"> on /pustaka/semua/semua/terbaru/{page}
 * - Search: HTML cards on /pencarian?q=
 * - Detail: JSON-LD for meta + HTML chapter links /komik/{slug}/kmapk/{n}
 * - Chapter pages: <img src="https://s1.cdn-guard.com/komikapk2-chapter/{slug}/chapter-{n}/image-XXXX.webp">
 */
export class KomikapkSource extends BaseSource {
	id = 'komikapk';
	name = 'Komikapk';
	baseUrl = 'https://komikapk.app';

	/** Extract JSON-LD from a script tag's raw HTML. */
	private jsonLd(html: string): unknown {
		const tag = BaseSource.tag(
			html,
			/<script\b[^>]*type="application\/ld\+json"[^>]*>[\s\S]*?<\/script>/i
		);
		const inner = BaseSource.inner(tag, 'script');
		if (!inner) return null;
		try {
			return JSON.parse(inner);
		} catch {
			return null;
		}
	}

	/** Normalise any site path to absolute URL. */
	private abs(url: string): string {
		if (!url) return '';
		if (url.startsWith('http')) return url;
		return new URL(url, this.baseUrl).toString();
	}

	/** Chapter ID is the relative path /komik/{slug}/kmapk/{n}. */
	private toChapterId(link: string): string {
		const u = new URL(link, this.baseUrl);
		return u.pathname.replace(/\/+$/g, '');
	}

	async getLatestManga(page: number): Promise<Manga[]> {
		try {
			const p = Number.isFinite(page) && page > 0 ? Math.floor(page) : 1;
			const html = await this.fetchHtml(`/pustaka/semua/semua/terbaru/${p}`);
			const ld = this.jsonLd(html) as {
				mainEntity?: { itemListElement?: Array<{ name: string; url: string }> };
			} | null;
			const items = ld?.mainEntity?.itemListElement || [];
			const res: Manga[] = [];
			for (const it of items) {
				if (!it.name || !it.url) continue;
				const slug = new URL(it.url).pathname.replace(/^\/komik\//, '').replace(/\/+$/g, '');
				if (!slug) continue;
				res.push({
					id: `/komik/${slug}`,
					title: it.name,
					cover: `https://s1.cdn-guard.com/komikapk2-cover/${slug}.webp`,
					sourceId: this.id
				});
			}
			return res;
		} catch (e) {
			console.error('[Komikapk] getLatestManga failed:', e);
			return [];
		}
	}

	async searchManga(query: string): Promise<Manga[]> {
		try {
			const html = await this.fetchHtml(`/pencarian?q=${encodeURIComponent(query)}`);
			const res: Manga[] = [];
			for (const { body } of BaseSource.records(
				html,
				/<a\b[^>]*href="\.[/]?komik\/[^"]*"[^>]*class="[^"]*border-base-300[^"]*"[^>]*>/gi
			)) {
				const link = BaseSource.attr(BaseSource.tag(body, /<a\b[^>]*>/i), 'href');
				const imgTag = BaseSource.tag(body, /<img\b[^>]*>/i);
				const cover = BaseSource.attr(imgTag, 'src');
				const titleTag = BaseSource.tag(
					body,
					/<div\b[^>]*class="[^"]*font-display[^"]*bg-base-2[^"]*"[^>]*>[\s\S]*?<\/div>/i
				);
				const title = BaseSource.text(titleTag);
				if (title && link) {
					const slug = link.replace(/^\.\/komik\//, '').replace(/\/+$/g, '');
					res.push({
						id: `/komik/${slug}`,
						title,
						cover: this.abs(cover),
						sourceId: this.id
					});
				}
			}
			return res;
		} catch (e) {
			console.error('[Komikapk] searchManga failed:', e);
			return [];
		}
	}

	async getMangaDetails(mangaId: string): Promise<MangaDetails> {
		try {
			// A chapter link reaches here as the manga id: /komik/{slug}/kmapk/{n} carries the
			// series in its first two segments, so the chapter part is dropped before the fetch.
			const path = (mangaId.startsWith('/') ? mangaId : `/${mangaId}`).replace(/\/kmapk\/.*$/, '');
			const html = await this.fetchHtml(path);

			// JSON-LD for meta
			const ld = this.jsonLd(html) as {
				name?: string;
				description?: string;
				image?: string;
				author?: { name?: string };
				genre?: Array<{ name?: string }>;
			} | null;

			// Chapter links from HTML: /komik/{slug}/kmapk/{n}. Read the anchor's own text:
			// the rows between two links carry the site's menu, which is not a chapter title.
			// The number can be decimal (52.1) or carry a suffix (179-end), and chapter 00 is
			// number 0, so match the whole suffix and key the de-dupe on the link, not the number.
			const chapters: Chapter[] = [];
			const seen = new Set<string>();
			for (const m of html.matchAll(
				/<a\b[^>]*href="(\/komik\/[^"]*\/kmapk\/(\d+(?:\.\d+)?)(?:-[a-z]+)?)"[^>]*>([\s\S]*?)<\/a>/gi
			)) {
				const id = this.toChapterId(m[1]);
				if (seen.has(id)) continue;
				seen.add(id);
				chapters.push({
					id,
					title: BaseSource.text(m[3]) || `Chapter ${m[2]}`,
					number: parseFloat(m[2]),
					date: ''
				});
			}
			chapters.sort((a, b) => b.number - a.number);

			const slug = path.replace(/^\/komik\//, '').replace(/\/+$/g, '');
			return {
				id: path,
				sourceId: this.id,
				title: ld?.name || slug,
				cover: ld?.image || `https://s1.cdn-guard.com/komikapk2-cover/${slug}.webp`,
				description: ld?.description || '',
				authors: ld?.author?.name ? [ld.author.name] : [],
				status: 'Ongoing',
				genres: (ld?.genre || []).map((g) => g.name).filter((g): g is string => !!g),
				chapters
			};
		} catch (e) {
			console.error('[Komikapk] getMangaDetails failed:', e);
			const slug = mangaId.replace(/^\/komik\//, '').replace(/\/+$/g, '');
			return {
				id: mangaId,
				sourceId: this.id,
				title: slug,
				cover: `https://s1.cdn-guard.com/komikapk2-cover/${slug}.webp`,
				description: '',
				authors: [],
				status: 'Ongoing',
				genres: [],
				chapters: []
			};
		}
	}

	async getChapterPages(chapterId: string): Promise<string[]> {
		try {
			const html = await this.fetchHtml(chapterId);
			const pages: string[] = [];
			for (const tag of BaseSource.tags(
				html,
				/<img\b[^>]*src="https:\/\/s1\.cdn-guard\.com\/komikapk2-chapter\/[^"]*"[^>]*>/gi
			)) {
				const src = BaseSource.attr(tag, 'src');
				if (src && !pages.includes(src)) pages.push(src);
			}
			return pages;
		} catch (e) {
			const msg = e instanceof Error ? e.message : String(e);
			if (msg.includes('404')) return [];
			console.error('[Komikapk] getChapterPages failed:', e);
			return [];
		}
	}
}
