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
 * - Covers from category archive HTML (wp.com image proxy) or REST thumbnail if present.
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

	private postToChapter(post: WPPost, categoryId: string): Chapter {
		// Extract chapter number from title or slug
		const title = BaseSource.decode(post.title.rendered);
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

	private extractImagesFromContent(content: string): string[] {
		const images: string[] = [];
		for (const tag of BaseSource.tags(content, /<img\b[^>]*>/gi)) {
			const src = BaseSource.attr(tag, 'src') || BaseSource.attr(tag, 'data-src');
			if (src && src.includes('komikkita1.b-cdn.net')) {
				images.push(src.startsWith('http') ? src : `https:${src}`);
			}
		}
		return images;
	}

	private async fetchCategoryCover(categoryId: string, categorySlug?: string): Promise<string> {
		// Fetch category archive page and extract the cover image
		// Archive URL uses slug: /category/{slug}/
		const slug = categorySlug || categoryId;
		try {
			const html = await this.fetchHtml(`/category/${slug}/`);
			// Look for the main cover image in the archive page
			// Pattern: <img src="https://i1.wp.com/komikkita.net/wp-content/uploads/.../Title.jpg?resize=305,445"
			const re =
				/<img[^>]+src=["']([^"']*wp-content\/uploads[^"']*\.(?:jpg|jpeg|png|webp)[^"']*)["']/gi;
			for (const m of html.matchAll(re)) {
				const url = m[1];
				if (url && !url.includes('svg') && !url.includes('lazyload') && !url.includes('resize=')) {
					return this.normalizeCover(url);
				}
			}
			// Fallback: try to find any wp.com image in the page (prefer larger ones without resize)
			const wpRe =
				/<img[^>]+(?:src|data-src)=["']([^"']*wp\.com\/komikkita\.net\/wp-content\/uploads[^"']*)["']/gi;
			for (const m of html.matchAll(wpRe)) {
				const url = m[1];
				if (!url.includes('resize=')) {
					return this.normalizeCover(url);
				}
			}
		} catch (e) {
			console.warn('[Komikkita] fetchCategoryCover failed:', e);
		}
		return '';
	}

	async getLatestManga(page: number): Promise<Manga[]> {
		try {
			const p = Number.isFinite(page) && page > 1 ? Math.floor(page) : 1;
			const data = await this.fetchJson<WPCategory[]>(
				`${KomikkitaSource.WP_REST}/categories?per_page=24&page=${p}&orderby=count&order=desc`
			);
			const manga = data.map((cat) => this.categoryToManga(cat));

			// Fetch covers for items that don't have one from yoast_head or featured media
			for (const m of manga) {
				if (!m.cover) {
					const cat = data.find((c) => String(c.id) === m.id);
					if (cat) m.cover = await this.fetchCategoryCover(m.id, cat.slug);
				}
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
			const manga = data.map((cat) => this.categoryToManga(cat));

			for (const m of manga) {
				if (!m.cover) {
					const cat = data.find((c) => String(c.id) === m.id);
					if (cat) m.cover = await this.fetchCategoryCover(m.id, cat.slug);
				}
			}
			return manga;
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

			// Cover from archive page
			cover = await this.fetchCategoryCover(categoryId, categorySlug);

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
			const posts = await this.fetchJson<WPPost[]>(
				`${KomikkitaSource.WP_REST}/posts?categories=${categoryId}&per_page=100&orderby=date&order=desc`
			);
			for (const post of posts) {
				chapters.push(this.postToChapter(post, categoryId));
			}
		} catch (e) {
			console.error('[Komikkita] getMangaDetails chapters failed:', e);
		}

		chapters.sort((a, b) => b.number - a.number);

		return {
			id: mangaId,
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
			// Extract images from the main content area
			const content =
				BaseSource.tag(html, /<div\b[^>]*class="[^"]*entry-content[^"]*"[^>]*>[\s\S]*?<\/div>/i) ||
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
