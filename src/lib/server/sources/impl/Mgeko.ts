import { BaseSource } from '../BaseSource';
import type { Manga, MangaDetails, Chapter } from '../types';

/**
 * Mgeko Adapter (mgeko.cc)
 * - Listing and search: `/browse-comics/data/` answers JSON whose `results_html` holds the
 *   server-rendered cards. `sort=latest` is the site's "Latest update" order, `q=` searches.
 *   The JS browse view reads the same endpoint, so the markup stays in sync.
 * - Details: `/manga/<slug>/` carries the header (title, cover, author, status, genres,
 *   description) but its chapter list stops at 50 rows, so chapters come from
 *   `/manga/<slug>/all-chapters/` (every row, each with a `<time datetime>`).
 * - Reader: `/reader/en/<slug>-chapter-N-eng-li/`; pages are `img.mgr-page`, of which the
 *   last one is a site credits banner and must be dropped.
 *
 * Parsing is regex over the raw HTML (no DOM); see BaseSource for the readers.
 */
export class MgekoSource extends BaseSource {
	id = 'mgeko';
	name = 'Mgeko';
	baseUrl = 'https://www.mgeko.cc';

	private abs(src: string): string {
		if (!src) return '';
		if (src.startsWith('http')) return src;
		if (src.startsWith('//')) return `https:${src}`;
		return `${this.baseUrl}${src.startsWith('/') ? '' : '/'}${src}`;
	}

	/** Collapse whitespace, including the non-breaking spaces the site uses in dates. */
	private clean(s: string): string {
		return (s || '').replace(/[\s\u00a0]+/g, ' ').trim();
	}

	/**
	 * Site path without host or query. Ids never keep a trailing slash: the route parameter
	 * `[...id]` sits behind a SvelteKit redirect that strips it, so the site's slashed URL
	 * must be rebuilt at fetch time (see `url`).
	 */
	private path(id: string): string {
		const p = (id.startsWith('http') ? new URL(id).pathname : id.split('?')[0]) || '';
		const clean = `/${p.replace(/^\/+/, '')}`;
		return clean.length > 1 ? clean.replace(/\/+$/, '') : clean;
	}

	/** The site answers 301 for a path without its trailing slash. */
	private url(path: string): string {
		return `${this.baseUrl}${path}/`;
	}

	/**
	 * Series path of an id. A chapter id is a reader path (`/reader/en/<slug>-chapter-20-eng-li`)
	 * with no series in it, so the reader gives the slug back to the series page.
	 */
	private seriesPath(id: string): string {
		const path = this.path(id);
		if (!path.startsWith('/reader/')) return path;
		const slug = path
			.split('/')
			.pop()!
			.replace(/-chapter-[\d.]+[\s\S]*$/i, '');
		return `/manga/${slug}`;
	}

	/** Cards of the browse endpoint: `<article class="comic-card">` with an `/manga/` link. */
	private cards(html: string): Manga[] {
		const res: Manga[] = [];
		for (const { body } of BaseSource.records(
			html,
			/<article\b[^>]*\bclass="[^"]*\bcomic-card\b/i
		)) {
			const href = BaseSource.attr(
				BaseSource.tag(body, /<a\b[^>]*href="\/manga\/[^"]*"[^>]*>/i),
				'href'
			);
			const img = BaseSource.tag(body, /<img\b[^>]*>/i);
			const title =
				this.clean(BaseSource.text(BaseSource.tag(body, /<h3\b[^>]*>[\s\S]*?<\/h3>/i))) ||
				this.clean(BaseSource.attr(img, 'alt'));
			if (!href || !title) continue;
			res.push({
				id: this.path(href),
				title,
				cover: this.abs(BaseSource.attr(img, 'src') || BaseSource.attr(img, 'data-src')),
				sourceId: this.id
			});
		}
		return res.filter((m, i, a) => a.findIndex((x) => x.id === m.id) === i);
	}

	async getLatestManga(page: number): Promise<Manga[]> {
		const p = Number.isFinite(page) && page > 1 ? Math.floor(page) : 1;
		try {
			const data = await this.fetchJson<{ results_html?: string }>(
				`/browse-comics/data/?sort=latest&page=${p}`
			);
			return this.cards(data.results_html || '');
		} catch (e) {
			console.error('[Mgeko] getLatestManga failed:', e);
			return [];
		}
	}

	async searchManga(query: string): Promise<Manga[]> {
		try {
			const data = await this.fetchJson<{ results_html?: string }>(
				`/browse-comics/data/?q=${encodeURIComponent(query)}`
			);
			return this.cards(data.results_html || '');
		} catch (e) {
			console.error('[Mgeko] searchManga failed:', e);
			return [];
		}
	}

	/**
	 * Chapter rows. `source` is the all-chapters page when it answers, the info page
	 * otherwise: both carry `data-orderno` rows, and the chapter number is in the link.
	 */
	private chapters(source: string): Chapter[] {
		const res: Chapter[] = [];
		const seen = new Set<string>();
		for (const { body } of BaseSource.records(source, /<li\b[^>]*\bdata-orderno=/i)) {
			const id = this.path(
				BaseSource.attr(BaseSource.tag(body, /<a\b[^>]*href="\/reader\/[^"]*"[^>]*>/i), 'href')
			);
			const number = parseFloat(id.match(/-chapter-([\d.]+)/i)?.[1] ?? '');
			if (!id || !Number.isFinite(number) || seen.has(id)) continue;
			seen.add(id);
			const time = BaseSource.tag(body, /<time\b[^>]*>[\s\S]*?<\/time>/i);
			res.push({
				id,
				title: `Chapter ${number}`,
				number,
				date: this.clean(
					BaseSource.text(time) ||
						BaseSource.attr(time, 'datetime') ||
						BaseSource.text(
							BaseSource.tag(
								body,
								/<span\b[^>]*\bclass="[^"]*\bchapter-stats\b[^"]*"[^>]*>[\s\S]*?<\/span>/i
							)
						)
				)
			});
		}
		return res.sort((a, b) => b.number - a.number);
	}

	/** Status is the `<strong>` in front of the `Status</small>` label. */
	private status(html: string): string {
		const at = html.search(/Status\s*<\/small>/i);
		if (at < 0) return '';
		const before = html.slice(0, at);
		const open = before.lastIndexOf('<strong');
		return open < 0 ? '' : this.clean(BaseSource.text(before.slice(open)));
	}

	/** Cover of the info page: the `figure.cover` image, whose real URL is in `data-src`. */
	private coverUrl(html: string): string {
		const img = BaseSource.tag(BaseSource.element(html, 'class', 'cover') || html, /<img\b[^>]*>/i);
		return this.abs(BaseSource.attr(img, 'data-src') || BaseSource.attr(img, 'src'));
	}

	async getMangaDetails(mangaId: string): Promise<MangaDetails> {
		const path = this.seriesPath(mangaId);
		// The two pages are independent, so both go out at once. The info page list is cut at
		// 50 rows, so it is only the fallback when the all-chapters page fails.
		const [html, all] = await Promise.all([
			this.fetchHtml(this.url(path)),
			this.fetchHtml(this.url(`${path}/all-chapters`)).catch((e) => {
				console.error('[Mgeko] all-chapters failed, using the info page list:', e);
				return null;
			})
		]);
		const chapters = this.chapters(all ?? html);

		const authors: string[] = [];
		for (const { body } of BaseSource.records(
			BaseSource.element(html, 'class', 'author') || '',
			/<span\b[^>]*\bitemprop="author"[^>]*>/i
		)) {
			const name = this.clean(BaseSource.text(BaseSource.inner(body, 'span')));
			if (name && !authors.includes(name)) authors.push(name);
		}

		const genres: string[] = [];
		for (const { body } of BaseSource.records(
			BaseSource.element(html, 'class', 'categories') || '',
			/<a\b[^>]*\bclass="[^"]*\bproperty-item\b/i
		)) {
			const name = this.clean(BaseSource.text(body));
			if (name && !genres.includes(name)) genres.push(name);
		}

		// The synopsis is prefixed with site boilerplate that ends at "The Summary is".
		const shown = this.clean(
			BaseSource.text(
				BaseSource.tag(html, /<p\b[^>]*\bclass="[^"]*\bdescription\b[^"]*"[^>]*>[\s\S]*?<\/p>/i)
			)
		);
		const cut = shown.search(/The Summary is/i);

		return {
			id: path,
			sourceId: this.id,
			title: this.clean(
				BaseSource.text(BaseSource.tag(html, /<h1\b[^>]*\bitemprop="name"[^>]*>[\s\S]*?<\/h1>/i))
			),
			cover: this.coverUrl(html),
			description: cut < 0 ? shown : shown.slice(cut + 'The Summary is'.length).trim(),
			authors,
			status: this.status(html),
			genres,
			chapters
		};
	}

	async getChapterPages(chapterId: string): Promise<string[]> {
		try {
			const html = await this.fetchHtml(this.url(this.path(chapterId)));
			const pages: string[] = [];
			for (const tag of BaseSource.tags(
				html,
				/<img\b[^>]*\bclass="[^"]*\bmgr-page\b[^"]*"[^>]*>/gi
			)) {
				const src = this.abs(BaseSource.attr(tag, 'src') || BaseSource.attr(tag, 'data-src'));
				if (!src || /credits/i.test(src) || pages.includes(src)) continue;
				pages.push(src);
			}
			return pages;
		} catch (e) {
			console.error('[Mgeko] getChapterPages failed:', e);
			return [];
		}
	}
}
