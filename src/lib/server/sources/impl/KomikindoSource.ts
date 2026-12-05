import { BaseSource } from '../BaseSource';
import type { Manga, MangaDetails, Chapter } from '../types';

/**
 * Komikindo Adapter (komikindo.ch)
 * Indonesian WordPress manga site.
 * - Listing & Search: server-rendered HTML, anchors with itemprop="url" wrap .animepost cards.
 * - Detail: /komik/{slug}/ — title in h1.entry-title, cover in .thumb img, description in .entry-content,
 *   metadata in .infox spans, genres in .genre-info, chapters in #chapter_list ul li.
 * - Chapter pages: /{slug}-chapter-{n}/ — images on multiple CDN domains (bukansiapasiapa.lol etc).
 */
export class KomikindoSource extends BaseSource {
	id = 'komikindo';
	name = 'Komikindo';
	baseUrl = 'https://komikindo.ch';

	/** Normalise any URL/id to a site path starting with '/'. */
	private normalizeLink(link: string): string {
		if (!link) return '';
		if (link.startsWith('http')) {
			const u = new URL(link);
			return u.pathname + (u.pathname.endsWith('/') ? '' : '/');
		}
		return link.startsWith('/') ? link : `/${link}`;
	}

	/** Extract first image src from a block of HTML. */
	private firstImg(html: string): string {
		const tag = BaseSource.tag(html, /<img\b[^>]*>/i);
		return BaseSource.attr(tag, 'src') || BaseSource.attr(tag, 'data-src');
	}

	/** Parse listing cards from /komik-terbaru/ or search results. */
	private cards(html: string): Manga[] {
		const res: Manga[] = [];
		// Each manga is in a .animepost div; the link wrapping the image has itemprop="url"
		for (const { body } of BaseSource.records(
			html,
			/<div\b[^>]*\bclass="[^"]*\banimepost\b[^"]*"[^>]*>[\s\S]*?<\/div>/gi
		)) {
			// Find the first anchor with itemprop="url" inside this card
			const linkTag = BaseSource.tag(body, /<a\b[^>]*\bitemprop="url"[^>]*>[\s\S]*?<\/a>/i);
			if (!linkTag) continue;

			const link = BaseSource.attr(BaseSource.tag(linkTag, /^<a\b[^>]*>/i), 'href');
			const titleAttr = BaseSource.attr(BaseSource.tag(linkTag, /^<a\b[^>]*>/i), 'title');
			const title = titleAttr?.replace(/^Komik\s+/i, '') || '';
			const cover = this.firstImg(linkTag);

			if (title && link) {
				res.push({
					id: this.normalizeLink(link),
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
			const path = page === 1 ? '/komik-terbaru/' : `/komik-terbaru/page/${page}/`;
			return this.cards(await this.fetchHtml(path));
		} catch (e) {
			console.error('[Komikindo] getLatestManga failed:', e);
			return [];
		}
	}

	async searchManga(query: string): Promise<Manga[]> {
		try {
			const path = `/?s=${encodeURIComponent(query)}`;
			return this.cards(await this.fetchHtml(path));
		} catch (e) {
			console.error('[Komikindo] searchManga failed:', e);
			return [];
		}
	}

	async getMangaDetails(mangaId: string): Promise<MangaDetails> {
		let path = this.normalizeLink(mangaId);
		let html = await this.fetchHtml(path);

		// A chapter path ("/slug-chapter-3/") answers 200, but that page carries a
		// chapter-suffixed title and only the newest chapters. Its "Daftar Chapter" link
		// points at the series, so follow it to get the real id and the full list.
		if (/-chapter-\d/.test(path)) {
			const navig = BaseSource.tag(
				html,
				/<div\b[^>]*\bclass="[^"]*\bnavig\b[^"]*"[^>]*>[\s\S]*?<\/div>/i
			);
			const series = this.normalizeLink(
				BaseSource.attr(BaseSource.tag(navig, /<a\b[^>]*href="[^"]*\/komik\/[^"]*"/i), 'href')
			);
			if (series && series !== path) {
				path = series;
				html = await this.fetchHtml(path);
			}
		}

		// Title: h1.entry-title > "Komik <title>"
		const h1 = BaseSource.tag(
			html,
			/<h1\b[^>]*\bclass="[^"]*\bentry-title\b[^"]*"[^>]*>[\s\S]*?<\/h1>/i
		);
		const title = BaseSource.text(h1).replace(/^Komik\s+/i, '');

		// Cover: .thumb img
		const thumb = BaseSource.tag(
			html,
			/<div\b[^>]*\bclass="[^"]*\bthumb\b[^"]*"[^>]*>[\s\S]*?<\/div>/i
		);
		const coverTag = BaseSource.tag(thumb, /<img\b[^>]*>/i);
		const cover = BaseSource.attr(coverTag, 'src') || BaseSource.attr(coverTag, 'data-src');

		// Description: .entry-content.entry-content-single[itemprop="description"]
		const descBlock = BaseSource.tag(
			html,
			/<div\b[^>]*\bclass="[^"]*\bentry-content-single\b[^"]*"[^>]*\bitemprop="description"[^>]*>[\s\S]*?<\/div>/i
		);
		const description = BaseSource.text(descBlock);

		// Metadata from .infox spans
		const infox = BaseSource.tag(
			html,
			/<div\b[^>]*\bclass="[^"]*\binfox\b[^"]*"[^>]*>[\s\S]*?<\/div>/i
		);
		let author = '';
		let status = 'Ongoing';
		const genres: string[] = [];

		for (const { body } of BaseSource.records(infox, /<span\b[^>]*>[\s\S]*?<\/span>/gi)) {
			const text = BaseSource.text(body);
			if (text.includes('Pengarang') || text.includes('Author')) {
				author = text.replace(/^.*?:\s*/, '').trim();
			}
			if (text.includes('Ilustrator')) {
				if (author) author += ', ';
				author += text.replace(/^.*?:\s*/, '').trim();
			}
			if (text.includes('Status')) {
				status = text.replace(/^.*?:\s*/, '').trim();
			}
			if (text.includes('Grafis') || text.includes('Genre')) {
				for (const a of BaseSource.tags(body, /<a\b[^>]*>[\s\S]*?<\/a>/gi)) {
					const g = BaseSource.text(a);
					if (g && !genres.includes(g)) genres.push(g);
				}
			}
			if (text.includes('Tema')) {
				for (const a of BaseSource.tags(body, /<a\b[^>]*>[\s\S]*?<\/a>/gi)) {
					const g = BaseSource.text(a);
					if (g && !genres.includes(g)) genres.push(g);
				}
			}
			if (text.includes('Jenis Komik')) {
				for (const a of BaseSource.tags(body, /<a\b[^>]*>[\s\S]*?<\/a>/gi)) {
					const g = BaseSource.text(a);
					if (g && !genres.includes(g)) genres.push(g);
				}
			}
		}

		// Genres also in .genre-info
		const genreInfo = BaseSource.tag(
			html,
			/<div\b[^>]*\bclass="[^"]*\bgenre-info\b[^"]*"[^>]*>[\s\S]*?<\/div>/i
		);
		for (const a of BaseSource.tags(genreInfo, /<a\b[^>]*>[\s\S]*?<\/a>/gi)) {
			const g = BaseSource.text(a);
			if (g && !genres.includes(g)) genres.push(g);
		}

		// Chapters from #chapter_list
		const chapterList = BaseSource.tag(
			html,
			/<div\b[^>]*\bid="chapter_list"[^>]*>[\s\S]*?<\/div>/i
		);
		const chapters: Chapter[] = [];
		for (const { body } of BaseSource.records(chapterList, /<li\b[^>]*>[\s\S]*?<\/li>/gi)) {
			const link = BaseSource.attr(
				BaseSource.tag(body, /<a\b[^>]*\bitemprop="url"[^>]*>/i),
				'href'
			);
			const titleTag = BaseSource.tag(body, /<a\b[^>]*\bitemprop="url"[^>]*>[\s\S]*?<\/a>/i);
			const chTitle = BaseSource.text(titleTag);
			const dateTag = BaseSource.tag(
				body,
				/<span\b[^>]*\bclass="[^"]*\bdt\b[^"]*"[^>]*>[\s\S]*?<\/span>/i
			);
			const date = BaseSource.text(dateTag);

			if (!link) continue;

			const numMatch =
				chTitle.match(/chapter\s*(\d+(?:\.\d+)?)/i) || link.match(/-chapter-(\d+(?:\.\d+)?)/i);
			const number = numMatch ? parseFloat(numMatch[1]) : 0;

			chapters.push({
				id: this.normalizeLink(link),
				title: chTitle || `Chapter ${number}`,
				number,
				date
			});
		}

		chapters.sort((a, b) => b.number - a.number);

		return {
			id: path,
			sourceId: this.id,
			title: title || path,
			cover: cover.startsWith('http') ? cover : cover ? `https:${cover}` : '',
			description: description || '',
			authors: author ? [author] : [],
			status,
			genres,
			chapters
		};
	}

	async getChapterPages(chapterId: string): Promise<string[]> {
		const html = await this.fetchHtml(this.normalizeLink(chapterId));
		const images: string[] = [];

		for (const tag of BaseSource.tags(html, /<img\b[^>]*>/gi)) {
			const src = BaseSource.attr(tag, 'src') || BaseSource.attr(tag, 'data-src');
			if (!src) continue;
			// Filter out ads, avatars, icons — keep only chapter images on CDN domains.
			// The CDN names the file behind a query string ("...jpeg?mi_revision=2"), and
			// the markup escapes the "&" as "&#038;". Two path schemes are in use:
			// `/media/<series>/<chapter>/...` and `/data/<series>/<chapter>/<hash>/...`.
			if (/\/(?:media|data)\//.test(src) && /\.(?:jpe?g|png|webp|gif)(?:[?#]|$)/i.test(src)) {
				images.push(BaseSource.decode(src));
			}
		}

		// Deduplicate (some pages load same image from multiple CDN hosts)
		const seen = new Set<string>();
		return images.filter((u) => {
			if (seen.has(u)) return false;
			seen.add(u);
			return true;
		});
	}
}
