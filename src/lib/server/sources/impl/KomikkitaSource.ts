import { BaseSource } from '../BaseSource';
import type { Manga, MangaDetails, Chapter } from '../types';

interface WPCategory {
	id: number;
	count: number;
	name: string;
	slug: string;
	link: string;
	yoast_head?: string;
	_embedded?: {
		'wp:featuredmedia'?: Array<{ source_url: string }>;
	};
}

interface WPPost {
	id: number;
	date: string;
	date_gmt: string;
	guid: { rendered: string };
	modified: string;
	modified_gmt: string;
	slug: string;
	status: string;
	type: string;
	link: string;
	title: { rendered: string };
	content: { rendered: string };
	excerpt: { rendered: string };
	categories: number[];
}

/**
 * Komikkita Adapter (komikkita.net)
 * Indonesian WordPress site with open REST API.
 * - Categories = manga titles (x-wp-total: ~2000). REST /wp-json/wp/v2/categories.
 * - Chapters = posts. REST /wp-json/wp/v2/posts?categories={id}.
 * - Chapter content has <img> tags pointing to komikkita1.b-cdn.net.
 * - Covers: the series cover on the site's own series list, else the category archive.
 *
 * Parsing uses BaseSource helpers only: records, tag, tags, attr, text, inner, open, element, elementAt, decode.
 * No cheerio, no new deps, no JSON.parse for HTML.
 */
export class KomikkitaSource extends BaseSource {
	id = 'komikkita';
	name = 'Komikkita';
	baseUrl = 'https://komikkita.net';

	private static readonly WP_REST = '/wp-json/wp/v2';

	private normalizeCover(raw: string): string {
		if (!raw) return '';
		if (raw.startsWith('http')) return raw;
		if (raw.startsWith('//')) return `https:${raw}`;
		return `${this.baseUrl}${raw.startsWith('/') ? '' : '/'}${raw}`;
	}

	private categoryToManga(cat: WPCategory): Manga {
		// Cover: try to extract from yoast_head og:image or featured media, else fallback to category archive fetch later
		let cover = '';
		if (cat.yoast_head) {
			const ogImg = cat.yoast_head.match(/og:image["\s]*content=["']([^"']+)["']/i);
			if (ogImg) cover = this.normalizeCover(ogImg[1]);
		}
		if (!cover && cat._embedded?.['wp:featuredmedia']?.[0]?.source_url) {
			cover = this.normalizeCover(cat._embedded['wp:featuredmedia'][0].source_url);
		}
		return {
			id: `/category/${cat.id}`,
			title: cat.name,
			cover,
			sourceId: this.id
		};
	}

	private postToChapter(post: WPPost, categoryId: string, seriesTitle = ''): Chapter {
		// Extract chapter number from title or slug
		let title = BaseSource.decode(post.title.rendered);
		// The site titles a post "<Series> Chapter <n>"; the series name is already the header.
		if (seriesTitle && title.toLowerCase().startsWith(seriesTitle.toLowerCase())) {
			title = title.slice(seriesTitle.length).trim();
		}
		let number = 0;
		const numMatch =
			title.match(/chapter\s*(\d+(?:\.\d+)?)/i) || post.slug.match(/-chapter-(\d+(?:\.\d+)?)/i);
		if (numMatch) number = parseFloat(numMatch[1]);

		return {
			id: `/category/${categoryId}/${post.slug}`,
			title,
			number,
			date: post.date
		};
	}

	/**
	 * Chapter pages from a chapter block. The page mixes them with theme art: the language
	 * flags and logo at the top, the loading spinner at the bottom, and resized card
	 * thumbnails further down. Only uploads images without a `?resize=` query are pages.
	 */
	private extractImagesFromContent(content: string): string[] {
		const images: string[] = [];
		for (const tag of BaseSource.tags(content, /<img\b[^>]*>/gi)) {
			const src = BaseSource.attr(tag, 'src') || BaseSource.attr(tag, 'data-src');
			if (!src) continue;
			if (
				/resize=|komikkita\.png|manga_thumbnail|(?:jp|kr|cn)-\d+\.png|loading[-_]?\d*\.gif|lazyload|cropped-|discord|telegram|-icon|logo/i.test(
					src
				)
			)
				continue;
			if (!/(?:komikkita1\.b-cdn\.net|\/wp-content\/uploads\/)/.test(src)) continue;
			images.push(src.startsWith('http') ? src : `https:${src}`);
		}
		return images;
	}

	/**
	 * The series cover on a category archive page: a `<noscript>` image with unquoted
	 * attributes and a `?resize=` query. Skip the site's own art (logo, icons, social links),
	 * which shares the same upload path.
	 */
	private coverFromArchive(html: string): string {
		const re =
			/(?:src|data-src)=["']?([^"'\s>]*(?:wp-content\/uploads|wp\.com\/komikkita\.net)[^"'\s>]*)/gi;
		for (const m of html.matchAll(re)) {
			const url = BaseSource.decode(m[1]);
			if (!/\.(?:jpe?g|png|webp)/i.test(url)) continue;
			if (/svg|lazyload|komikkita\.png|cropped-|discord|telegram|-icon|logo/i.test(url)) continue;
			return this.normalizeCover(url);
		}
		return '';
	}
	private async fetchCategoryCover(categoryId: string, categorySlug?: string): Promise<string> {
		const slug = categorySlug || categoryId;
		try {
			return this.coverFromArchive(await this.fetchHtml(`/category/${slug}/`));
		} catch (e) {
			console.warn('[Komikkita] fetchCategoryCover failed:', e);
			return '';
		}
	}
	/** The category list with a cover per item, for the listing and the search. */
	private async withCovers(data: WPCategory[]): Promise<Manga[]> {
		const manga = data.map((cat) => this.categoryToManga(cat));
		await Promise.all(
			data.map(async (cat, i) => {
				if (!manga[i].cover)
					manga[i].cover = await this.fetchCategoryCover(String(cat.id), cat.slug);
			})
		);
		return manga;
	}
	/**
	 * Chapters come from the WP REST posts endpoint, which caps one page at 100 rows.
	 * A long series (Martial Peak: 3860) needs the following pages too; 5 of them are
	 * fetched at a time, which keeps the wait at a few seconds.
	 * Shortcut: stop at 40 pages, a series of 4000 chapters; nothing there is longer.
	 */
	private async fetchAllPosts(categoryId: string): Promise<WPPost[]> {
		const posts: WPPost[] = [];
		for (let start = 1; start <= 40; start += 5) {
			const batch = await Promise.all(
				[0, 1, 2, 3, 4]
					.map((i) => start + i)
					.filter((page) => page <= 40)
					.map((page) =>
						this.fetchJson<WPPost[]>(
							`${KomikkitaSource.WP_REST}/posts?categories=${categoryId}&per_page=100&page=${page}&orderby=date&order=desc&_fields=id,date,slug,title`
						).catch(() => null)
					)
			);
			for (const rows of batch) if (rows) posts.push(...rows);
			// Past the last page the endpoint answers 400, and the last real page is short.
			// A page that failed is neither: only a page that answered stops the walk, so one
			// bad response cannot drop every chapter behind it.
			if (batch.some((rows) => rows && rows.length < 100)) break;
		}
		return posts;
	}

	/**
	 * The site's own series list: newest update first, 20 series a page, each card with the
	 * series title and cover. The list is the only place that knows the order and the cards.
	 */
	private async listCards(
		page: number
	): Promise<Array<{ slug: string; title: string; cover: string }>> {
		const html = await this.fetchHtml(`/manga/?page=${page}&order=update`);
		const cards: Array<{ slug: string; title: string; cover: string }> = [];
		for (const chunk of html.split('class="bsx"').slice(1)) {
			const link = chunk.match(/<a href="[^"]*\/manga\/([^"\/]+)\/" title="([^"]*)"/);
			const img = chunk.match(
				/(?:data-src|src)="(https:\/\/[^"]*(?:wp-content\/uploads|wp\.com)[^"]*)"/
			);
			// Cards repeat in the page's side blocks; only the ones with a cover count.
			if (link && img) {
				cards.push({ slug: link[1], title: BaseSource.decode(link[2]), cover: img[1] });
			}
		}
		return cards;
	}

	async getLatestManga(page: number): Promise<Manga[]> {
		try {
			const p = Number.isFinite(page) && page > 1 ? Math.floor(page) : 1;
			const cards = await this.listCards(p);
			if (!cards.length) return [];
			// A duplicated series page takes a "-2" suffix; the term itself keeps the stem.
			const stem = (slug: string) => slug.replace(/-\d+$/, '');
			const slugs = [...new Set(cards.flatMap((card) => [card.slug, stem(card.slug)]))];
			// The cards carry the slug; one batch turns the slugs into the series term ids.
			const cats = await this.fetchJson<WPCategory[]>(
				`${KomikkitaSource.WP_REST}/categories?slug=${slugs.join(',')}&per_page=100&_fields=id,slug`
			).catch(() => [] as WPCategory[]);
			const idBySlug = new Map(cats.map((cat) => [cat.slug, cat.id]));
			const seen = new Set<number>();
			const manga: Manga[] = [];
			for (const card of cards) {
				const id = idBySlug.get(card.slug) ?? idBySlug.get(stem(card.slug));
				if (!id || seen.has(id)) continue;
				seen.add(id);
				manga.push({
					id: `/category/${id}`,
					title: card.title,
					cover: card.cover,
					sourceId: this.id
				});
			}
			return manga;
		} catch (e) {
			console.error('[Komikkita] getLatestManga failed:', e);
			return [];
		}
	}

	async searchManga(query: string): Promise<Manga[]> {
		try {
			const data = await this.fetchJson<WPCategory[]>(
				`${KomikkitaSource.WP_REST}/categories?search=${encodeURIComponent(query)}&per_page=24`
			);

			return await this.withCovers(data);
		} catch (e) {
			console.error('[Komikkita] searchManga failed:', e);
			return [];
		}
	}

	async getMangaDetails(mangaId: string): Promise<MangaDetails> {
		const categoryId = mangaId.match(/^\/category\/(\d+)/)?.[1] ?? mangaId;

		// First get category info to find slug
		let categorySlug = categoryId;
		try {
			const catData = await this.fetchJson<WPCategory>(
				`${KomikkitaSource.WP_REST}/categories/${categoryId}`
			);
			categorySlug = catData.slug;
		} catch (e) {
			console.warn('[Komikkita] getMangaDetails category fetch failed:', e);
		}

		const categoryUrl = `/category/${categorySlug}/`;

		let title = '';
		let cover = '';
		let description = '';
		let status = 'Ongoing';
		const genres: string[] = [];
		const chapters: Chapter[] = [];

		try {
			// Fetch category archive for title, cover, description
			const html = await this.fetchHtml(categoryUrl);

			// Title from <title> - format: "Baca Komik {Title} Bahasa Indonesia - KomikKita"
			const titleTag = BaseSource.tag(html, /<title\b[^>]*>[\s\S]*?<\/title>/i);
			if (titleTag) {
				title = BaseSource.text(titleTag)
					.replace(/^Baca Komik\s+/i, '')
					.replace(/\s*Bahasa Indonesia\s*-\s*KomikKita.*$/i, '')
					.replace(/\s*-\s*KomikKita.*$/i, '')
					.trim();
			}

			// Cover from the archive page already read here, not a second fetch of it.
			cover = this.coverFromArchive(html);

			// Description from meta description
			const metaDesc = BaseSource.tag(html, /<meta\b[^>]*name=["']description["'][^>]*>/i);
			if (metaDesc) {
				description = BaseSource.attr(metaDesc, 'content') || '';
			}

			// Try to extract status from page content
			const statusMatch = html.match(/Status\s*[>:]\s*([^<\n]+)/i);
			if (statusMatch) {
				status = BaseSource.decode(statusMatch[1]).trim();
			}

			// Genres from tags/categories in the page
			const genreRe = /<a[^>]*rel=["']tag["'][^>]*>([^<]+)<\/a>/gi;
			for (const m of html.matchAll(genreRe)) {
				const g = BaseSource.decode(m[1]).trim();
				if (g && !genres.includes(g)) genres.push(g);
			}
		} catch (e) {
			console.warn('[Komikkita] getMangaDetails archive fetch failed:', e);
		}

		// Fallback title from category name if extraction failed
		if (!title) {
			try {
				const catData = await this.fetchJson<WPCategory>(
					`${KomikkitaSource.WP_REST}/categories/${categoryId}`
				);
				title = catData.name;
			} catch {
				title = mangaId;
			}
		}

		try {
			// Fetch chapters via REST
			const posts = await this.fetchAllPosts(categoryId);
			for (const post of posts) {
				chapters.push(this.postToChapter(post, categoryId, title));
			}
		} catch (e) {
			console.error('[Komikkita] getMangaDetails chapters failed:', e);
		}

		chapters.sort((a, b) => b.number - a.number);

		return {
			// Canonical series id: a chapter path may reach here, and only /category/<n> is the series.
			id: `/category/${categoryId}`,
			sourceId: this.id,
			title,
			cover,
			description: BaseSource.decode(description),
			authors: [],
			status,
			genres,
			chapters
		};
	}

	async getChapterPages(chapterId: string): Promise<string[]> {
		// chapterId format: /category/{categoryId}/{post-slug}
		const match = chapterId.match(/^\/category\/(\d+)\/(.+)$/);
		if (!match) return [];

		const [, , postSlug] = match;
		const postUrl = `/${postSlug}/`;

		try {
			// Fetch chapter HTML page
			const html = await this.fetchHtml(postUrl);
			// The pages sit in the theme's reader block. Take it to the end of the page: the
			// block nests divs, so a non-greedy close would cut before the first page.
			const content =
				BaseSource.tag(html, /<div\b[^>]*\bid="readerarea"[^>]*>[\s\S]*$/i) ||
				BaseSource.tag(html, /<div\b[^>]*class="[^"]*entry-content[^"]*"[^>]*>[\s\S]*$/i) ||
				html;
			const images = this.extractImagesFromContent(content);
			if (images.length > 0) return images;

			// Fallback: try to get from REST API
			const posts = await this.fetchJson<WPPost[]>(
				`${KomikkitaSource.WP_REST}/posts?slug=${encodeURIComponent(postSlug)}`
			);
			if (posts.length > 0) {
				return this.extractImagesFromContent(posts[0].content.rendered);
			}
		} catch (e) {
			console.error('[Komikkita] getChapterPages failed:', e);
		}
		return [];
	}
}
