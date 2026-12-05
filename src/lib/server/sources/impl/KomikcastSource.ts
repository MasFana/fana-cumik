import { BaseSource } from '../BaseSource';
import type { Manga, MangaDetails, Chapter } from '../types';

interface KomikcastListJson {
	mainEntity?: {
		itemListElement?: Array<{
			url: string;
			name: string;
		}>;
	};
}

interface KomikcastDetailJson {
	'@type'?: string;
	name?: string;
	description?: string;
	image?: string;
	genre?: string[];
	author?: Array<{ name: string }>;
	aggregateRating?: { ratingValue: string };
}

interface KomikcastChapterApiResponse {
	data: Array<{
		id: number;
		slug: string;
		number: number;
		number_label: string;
		title: string;
		published_at: string;
	}>;
	links: { first: string; last: string; prev: string | null; next: string | null };
	meta: { current_page: number; last_page: number; total: number; per_page: number };
}
interface KomikcastSeriesApi {
	data?: { type?: string; format?: string };
}

/**
 * Komikcast Adapter (komikcast.top)
 * Indonesian manga/manhwa/manhua site.
 * - Listing & Search: JSON-LD CollectionPage/ItemList in page HTML.
 * - Details: JSON-LD BookSeries + chapter API /api/v1/series/{slug}/chapters.
 * - Chapter pages: server-rendered HTML with <img src> on the page host
 *   img.klikcdn.com (where the site moved its chapter images) or the older
 *   komikcast.top/kc-img. The cover (komikcast.top/storage/posters) and the logo
 *   (/assets/) sit on neither, so the src match alone keeps them out.
 * - Image host: komikcast.top/kc-img (no Referer needed, referrerpolicy=no-referrer).
 * - Web novels share the slug space but store their text, not images: search drops them and
 *   a novel series keeps its metadata with an empty chapter list.
 */
export class KomikcastSource extends BaseSource {
	id = 'komikcast';
	name = 'Komikcast';
	baseUrl = 'https://komikcast.top';

	/**
	 * Extract first JSON-LD script of given @type from HTML.
	 * The site embeds structured data in <script type="application/ld+json">.
	 */
	private extractJsonLd<T>(html: string, type: string): T | null {
		const scripts = BaseSource.tags(
			html,
			/<script\b[^>]*type="application\/ld\+json"[^>]*>[\s\S]*?<\/script>/gi
		);
		for (const s of scripts) {
			const content = BaseSource.inner(s, 'script');
			if (!content) continue;
			try {
				const data = JSON.parse(content);
				if (
					data['@type'] === type ||
					(Array.isArray(data) && data.some((d: { '@type'?: string }) => d['@type'] === type))
				) {
					return Array.isArray(data)
						? data.find((d: { '@type'?: string }) => d['@type'] === type)
						: data;
				}
			} catch {
				// ignore malformed JSON-LD
			}
		}
		return null;
	}

	/** Normalize any URL/path to a relative path starting with '/' (no query). */
	private toPath(input: string): string {
		if (!input) return '/';
		try {
			const u = new URL(
				input.startsWith('http')
					? input
					: `${this.baseUrl}${input.startsWith('/') ? '' : '/'}${input}`
			);
			const path = u.pathname;
			return path.endsWith('/') ? path : path + '/';
		} catch {
			const p = input.replace(/^https?:\/\/[^/]+/, '').split('?')[0];
			return p.startsWith('/') ? p : '/' + p;
		}
	}

	/** Extract slug from manga path like "/i-am-a-max-level-priestess-in-another-world/". */
	private getMangaSlug(mangaId: string): string {
		return mangaId.replace(/^\/|\/+$/g, '');
	}

	/** Parse listing cards from HTML (uses JSON-LD ItemList + HTML card fallback for covers). */
	private parseListing(html: string): Manga[] {
		const res: Manga[] = [];

		// First try JSON-LD (CollectionPage -> ItemList) to get all items with titles/URLs
		const coll = this.extractJsonLd<KomikcastListJson>(html, 'CollectionPage');
		const items = coll?.mainEntity?.itemListElement;

		// Build a map of cover images from HTML cards (JSON-LD doesn't include covers)
		const coverMap = new Map<string, string>();
		for (const { body } of BaseSource.records(
			html,
			/<a\b[^>]*class="[^"]*card card-hover overflow-hidden[^"]*"[^>]*>/gi
		)) {
			const link = BaseSource.attr(BaseSource.open(body), 'href');
			const imgTag = BaseSource.tag(body, /<img\b[^>]*>/i);
			const cover = BaseSource.attr(imgTag, 'src') || BaseSource.attr(imgTag, 'data-src');
			if (link && cover)
				coverMap.set(this.toPath(link), cover.startsWith('http') ? cover : `https:${cover}`);
		}

		if (items && items.length > 0) {
			for (const it of items) {
				const path = this.toPath(it.url);
				res.push({
					id: path,
					title: it.name,
					cover: coverMap.get(path) || '',
					sourceId: this.id
				});
			}
			return res;
		}

		// Fallback: parse HTML cards if JSON-LD missing
		for (const { body } of BaseSource.records(
			html,
			/<a\b[^>]*class="[^"]*card card-hover overflow-hidden[^"]*"[^>]*>/gi
		)) {
			const link = BaseSource.attr(BaseSource.open(body), 'href');
			const imgTag = BaseSource.tag(body, /<img\b[^>]*>/i);
			const cover = BaseSource.attr(imgTag, 'src') || BaseSource.attr(imgTag, 'data-src');
			const h3 = BaseSource.tag(body, /<h3\b[^>]*>[\s\S]*?<\/h3>/i);
			const title = BaseSource.text(h3);

			if (title && link) {
				res.push({
					id: this.toPath(link),
					title,
					cover: cover.startsWith('http') ? cover : cover ? `https:${cover}` : '',
					sourceId: this.id
				});
			}
		}
		return res;
	}

	async getLatestManga(page: number): Promise<Manga[]> {
		try {
			const path = page <= 1 ? '/manga/' : `/manga/page/${page}/`;
			const html = await this.fetchHtml(path);
			return this.parseListing(html);
		} catch (e) {
			console.error('[Komikcast] getLatestManga failed:', e);
			return [];
		}
	}

	async searchManga(query: string): Promise<Manga[]> {
		try {
			const html = await this.fetchHtml(`/search?q=${encodeURIComponent(query)}`);
			const mangas = this.parseListing(html);
			// Search mixes novel entries in; the cards carry no type, so the series API tells.
			// A failed check keeps the card: the detail page hides a novel's chapters anyway.
			const novels = await Promise.all(
				mangas.map((m) => this.isNovelSeries(m.id).catch(() => false))
			);
			return mangas.filter((_, i) => !novels[i]);
		} catch (e) {
			console.error('[Komikcast] searchManga failed:', e);
			return [];
		}
	}

	/**
	 * Every chapter of a series. The endpoint caps one page at 500 rows, so a longer series
	 * needs the following pages too. Page 1 carries `meta.last_page`, so the rest goes out 6
	 * at a time: martial-peak (4660 chapters, 10 pages) needs 1 round of 6 plus 3. Without a
	 * page count the old page-by-page probe runs, and an empty page still ends the list.
	 * 100 pages is only a runaway guard for an API that repeats rows forever.
	 */
	private async fetchChapters(slug: string): Promise<KomikcastChapterApiResponse['data']> {
		const page = (n: number) =>
			this.fetchJson<KomikcastChapterApiResponse>(
				`/api/v1/series/${encodeURIComponent(slug)}/chapters?order=desc&per_page=500&page=${n}`
			);
		let res = await page(1);
		const all = [...(res.data || [])];
		const last = Math.min(res.meta?.last_page ?? 0, 100);
		if (!last) {
			for (let n = 2; all.length > 0 && n <= 100; n++) {
				res = await page(n);
				if (!res.data?.length) break;
				all.push(...res.data);
			}
			return all;
		}
		const queue: number[] = [];
		for (let n = 2; n <= last; n++) queue.push(n);
		while (queue.length) {
			// Promise.all keeps the page order; one failed page fails the render, as before.
			const pages = await Promise.all(queue.splice(0, 6).map(page));
			for (const p of pages) {
				if (!p.data?.length) return all; // an announced page that is empty ends the list
				all.push(...p.data);
			}
		}
		return all;
	}
	/**
	 * Komikcast also hosts web novels: same slug space, same chapter list, but the chapter
	 * pages hold text in a novel-reader and no images. The app's reader has nothing to show,
	 * so a novel series keeps its metadata and loses its chapters.
	 */
	private isNovelPage(html: string): boolean {
		return /<title>[^<]*Baca Novel/i.test(html);
	}
	private async isNovelSeries(path: string): Promise<boolean> {
		const { data } = await this.fetchJson<KomikcastSeriesApi>(
			`/api/v1/series/${encodeURIComponent(this.getMangaSlug(path))}`
		);
		return data?.format === 'novel' || data?.type === 'Novel';
	}
	/** Series path from a chapter page's breadcrumb (item 2: home, series, chapter). */
	private async seriesOfChapter(path: string): Promise<string | null> {
		try {
			const crumbs = this.extractJsonLd<{ itemListElement?: { item?: string }[] }>(
				await this.fetchHtml(path),
				'BreadcrumbList'
			);
			const series = crumbs?.itemListElement?.[1]?.item;
			const resolved = series ? this.toPath(series) : '';
			return resolved && resolved !== path ? resolved : null;
		} catch (e) {
			console.error('[Komikcast] seriesOfChapter failed:', e);
			return null;
		}
	}
	async getMangaDetails(mangaId: string): Promise<MangaDetails> {
		let path = mangaId.startsWith('/') ? mangaId : `/${mangaId}`;
		// A chapter link reaches here as the manga id: the reader keeps the whole chapter path
		// (/one-piece-chapter-1-bahasa-indonesia) for the manga. Every chapter slug carries
		// "-chapter-", and the chapter page's breadcrumb names its series, which is what the
		// chapter list and the prev/next links need.
		if (/-chapter-/.test(path)) path = (await this.seriesOfChapter(path)) || path;
		const slug = this.getMangaSlug(path);

		try {
			const [detailHtml, chapterRows] = await Promise.all([
				this.fetchHtml(path),
				this.fetchChapters(slug)
			]);

			// Parse BookSeries JSON-LD
			const book = this.extractJsonLd<KomikcastDetailJson>(detailHtml, 'BookSeries');

			const title =
				book?.name ||
				BaseSource.text(BaseSource.tag(detailHtml, /<h1\b[^>]*>[\s\S]*?<\/h1>/i)).replace(
					/\s+Bahasa Indonesia\s*$/i,
					''
				);
			const cover = book?.image || '';

			// Description: JSON-LD first, fallback to HTML Sinopsis section
			let description = book?.description || '';
			if (!description) {
				// Pattern: <h2...>Sinopsis</h2> followed by <div class="text-ink-200...">
				const afterH2 = detailHtml.split(/<h2[^>]*>Sinopsis<\/h2>/i)[1];
				if (afterH2) {
					const divHtml = BaseSource.tag(
						afterH2,
						/<div[^>]*class="[^"]*text-ink-200[^"]*"[^>]*>[\s\S]*?<\/div>/i
					);
					description = BaseSource.text(divHtml).trim();
				}
			}

			// Genres: JSON-LD only (HTML nav genres are global, not manga-specific)
			const genres: string[] = book?.genre || [];

			// Authors: JSON-LD first, fallback to HTML Author field
			let authors = book?.author?.map((a) => a.name) || [];
			if (authors.length === 0) {
				const authorDt = BaseSource.tag(
					detailHtml,
					/<dt[^>]*>Author<\/dt>[\s\S]*?<dd[^>]*>[\s\S]*?<\/dd>/i
				);
				if (authorDt) {
					const authorText = BaseSource.text(
						BaseSource.tag(authorDt, /<dd[^>]*>[\s\S]*?<\/dd>/i)
					).trim();
					if (authorText)
						authors = authorText
							.split(/[,;]/)
							.map((s) => s.trim())
							.filter(Boolean);
				}
			}

			// Status: check for pill-ongoing/pill-completed badge (manga-specific, not nav)
			let status = 'Unknown';
			if (detailHtml.includes('pill-ongoing')) status = 'Ongoing';
			else if (detailHtml.includes('pill-completed')) status = 'Completed';
			else if (detailHtml.includes('>Tamat<')) status = 'Completed';
			else status = 'Completed'; // default to completed if no badge found

			// Build chapters from API (newest first via order=desc); a novel has none to show.
			const chapters: Chapter[] = this.isNovelPage(detailHtml)
				? []
				: chapterRows.map((c) => ({
						id: this.toPath(c.slug),
						title: c.number_label || `Chapter ${c.number}`,
						number: c.number,
						date: c.published_at
					}));

			return {
				id: path,
				sourceId: this.id,
				title: title || slug,
				cover: cover.startsWith('http') ? cover : cover ? `https:${cover}` : '',
				description,
				authors,
				status,
				genres,
				chapters
			};
		} catch (e) {
			console.error('[Komikcast] getMangaDetails failed:', e);
			const slug = this.getMangaSlug(path);
			return {
				id: path,
				sourceId: this.id,
				title: slug,
				cover: '',
				description: '',
				authors: [],
				status: 'Unknown',
				genres: [],
				chapters: []
			};
		}
	}

	async getChapterPages(chapterId: string): Promise<string[]> {
		const path = chapterId.startsWith('/') ? chapterId : `/${chapterId}`;

		try {
			const html = await this.fetchHtml(path);
			const images: string[] = [];

			// Chapter images in the reader area: the current img.klikcdn.com host, or the
			// older komikcast.top/kc-img. The src repeats a few times per page.
			for (const tag of BaseSource.tags(
				html,
				/<img\b[^>]*src="https:\/\/(?:img\.klikcdn\.com|komikcast\.top\/kc-img)\/[^"]*"[^>]*>/gi
			)) {
				const src = BaseSource.attr(tag, 'src');
				if (src && !images.includes(src)) images.push(src);
			}

			return images;
		} catch (e) {
			console.error('[Komikcast] getChapterPages failed:', e);
			return [];
		}
	}
}
