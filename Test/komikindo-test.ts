import { KomikindoSource } from '../src/lib/server/sources/impl/KomikindoSource';

async function main() {
	const s = new KomikindoSource();
	console.log('--- Komikindo Adapter Test ---\n');

	// 1. getLatestManga (page 1)
	console.log('[1] getLatestManga(page=1)');
	const latest = await s.getLatestManga(1);
	console.log(`    Count: ${latest.length}`);
	if (latest.length > 0) {
		const m = latest[0];
		console.log(`    First: id=${m.id} title="${m.title}" cover="${m.cover}"`);
		if (m.cover) {
			try {
				const head = await fetch(m.cover, { method: 'HEAD', redirect: 'follow' });
				console.log(`    Cover HEAD: ${head.status} ${head.statusText}`);
			} catch (e) {
				console.log(`    Cover fetch failed: ${e}`);
			}
		}
	}
	console.log();

	// 2. searchManga
	console.log('[2] searchManga("overgeared")');
	const search = await s.searchManga('overgeared');
	console.log(`    Count: ${search.length}`);
	if (search.length > 0) {
		const m = search[0];
		console.log(`    First: id=${m.id} title="${m.title}" cover="${m.cover}"`);
	}
	console.log();

	// 3. getMangaDetails (use first search result or known slug)
	const testId = search.length > 0 ? search[0].id : '/komik/overgeared/';
	console.log(`[3] getMangaDetails(${testId})`);
	const details = await s.getMangaDetails(testId);
	console.log(`    Title: ${details.title}`);
	console.log(`    Cover: ${details.cover}`);
	console.log(`    Authors: ${details.authors.join(', ') || '(none)'}`);
	console.log(`    Status: ${details.status}`);
	console.log(`    Genres: ${details.genres.join(', ') || '(none)'}`);
	console.log(`    Chapters: ${details.chapters.length}`);
	if (details.chapters.length > 0) {
		const c = details.chapters[0];
		console.log(`    Latest chapter: #${c.number} id=${c.id} title="${c.title}" date="${c.date}"`);
	}
	if (details.cover) {
		try {
			const head = await fetch(details.cover, { method: 'HEAD', redirect: 'follow' });
			console.log(`    Cover HEAD: ${head.status} ${head.statusText}`);
		} catch (e) {
			console.log(`    Cover fetch failed: ${e}`);
		}
	}
	console.log();

	// 4. getChapterPages (use first chapter)
	if (details.chapters.length > 0) {
		const chId = details.chapters[0].id;
		console.log(`[4] getChapterPages(${chId})`);
		const pages = await s.getChapterPages(chId);
		console.log(`    Image count: ${pages.length}`);
		if (pages.length > 0) {
			console.log(`    First: ${pages[0]}`);
			console.log(`    Last:  ${pages[pages.length - 1]}`);
			try {
				const head = await fetch(pages[0], { method: 'HEAD', redirect: 'follow' });
				console.log(`    First image HEAD: ${head.status} ${head.statusText}`);
			} catch (e) {
				console.log(`    Image fetch failed: ${e}`);
			}
		}
		console.log();
	}

	console.log('--- Test Complete ---');
}

main().catch((e) => {
	console.error('Test crashed:', e);
	process.exit(1);
});
