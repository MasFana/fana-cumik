import { NhentaiSource } from '../src/lib/server/sources/impl/Nhentai';

const source = new NhentaiSource();

async function main() {
	console.log('=== getLatestManga(1) ===');
	const latest = await source.getLatestManga(1);
	console.log('Count:', latest.length);
	console.log(
		'First 2:',
		latest.slice(0, 2).map((m) => ({ id: m.id, title: m.title, cover: m.cover }))
	);

	console.log('\n=== searchManga("test") ===');
	const search = await source.searchManga('test');
	console.log('Count:', search.length);
	console.log(
		'First 2:',
		search.slice(0, 2).map((m) => ({ id: m.id, title: m.title, cover: m.cover }))
	);

	const testId = latest[0]?.id || search[0]?.id || '702760';
	console.log('\n=== getMangaDetails(', testId, ') ===');
	const details = await source.getMangaDetails(testId);
	console.log('Title:', details.title);
	console.log('Authors:', details.authors);
	console.log('Genres:', details.genres.slice(0, 10));
	console.log(
		'Chapters:',
		details.chapters.length,
		details.chapters.map((c) => ({ id: c.id, title: c.title }))
	);
	console.log('Cover:', details.cover);
	console.log('Description:', details.description?.slice(0, 200));

	console.log('\n=== getChapterPages(', testId, ') ===');
	const pages = await source.getChapterPages(testId);
	console.log('Pages count:', pages.length);
	console.log('First 3:', pages.slice(0, 3));
}

main().catch(console.error);
