/**
 * Reading history against a stubbed localStorage: corrupt payloads, the entry cap and dedupe.
 * `$app/environment` is aliased to Test/stub-app-env.ts by the bundling command.
 */
const store = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
	getItem: (k: string) => store.get(k) ?? null,
	setItem: (k: string, v: string) => void store.set(k, v),
	removeItem: (k: string) => void store.delete(k),
	clear: () => store.clear(),
	key: (i: number) => Array.from(store.keys())[i] ?? null,
	get length() {
		return store.size;
	}
} as Storage;

const KEY = 'fana-cumik_history';
const {
	getHistory,
	saveReading,
	getLastRead,
	removeFromHistory,
	saveChapterProgress,
	getChapterProgress
} = await import('../src/lib/stores/history');

let fail = 0;
const ok = (name: string, cond: boolean, extra = '') => {
	if (!cond) fail++;
	console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra ? ` — ${extra}` : ''}`);
};

const entry = (id: string) => ({
	mangaId: id,
	mangaSlug: id,
	mangaTitle: id,
	cover: `https://komikcast.top/${id}.png`,
	chapterId: 'c1',
	chapterTitle: 'Chapter 1',
	chapterNumber: 1,
	sourceId: 'komikcast'
});

// Corrupt payloads must read as "no history" instead of throwing.
for (const [label, raw] of [
	['JSON null', 'null'],
	['JSON object', '{"a":1}'],
	['JSON string', '"oops"'],
	['broken JSON', '{"a":'],
	['empty string', '']
] as const) {
	store.set(KEY, raw);
	let value: unknown = 'THREW';
	try {
		value = getHistory();
	} catch (e) {
		value = `THREW ${(e as Error).message}`;
	}
	ok(`getHistory(${label}) -> array`, Array.isArray(value) && value.length === 0, String(value));
	let last: unknown = 'THREW';
	try {
		last = getLastRead('x');
	} catch (e) {
		last = `THREW ${(e as Error).message}`;
	}
	ok(`getLastRead(${label}) -> null`, last === null, String(last));
}

// A corrupt payload must not block a later write.
store.set(KEY, 'null');
let threw = '';
try {
	saveReading(entry('m1'));
} catch (e) {
	threw = (e as Error).message;
}
ok('saveReading recovers from corrupt data', threw === '' && getHistory().length === 1, threw);

// Same manga twice: one entry, newest first, timestamp set.
saveReading(entry('m1'));
saveReading(entry('m2'));
let h = getHistory();
ok('dedupe by mangaId', h.length === 2 && h[0].mangaId === 'm2' && h[1].mangaId === 'm1');
ok('timestamp written', h[0].timestamp > 0);

// Cap at 50, oldest dropped.
for (let i = 0; i < 60; i++) saveReading(entry(`n${i}`));
h = getHistory();
ok('cap at 50', h.length === 50, `len=${h.length}`);
ok(
	'newest kept',
	h[0].mangaId === 'n59' && h[49].mangaId === 'n10',
	`${h[0].mangaId}..${h[49].mangaId}`
);

removeFromHistory('n59');
ok('removeFromHistory', getHistory().length === 49 && getHistory()[0].mangaId === 'n58');

// Chapter progress survives a corrupt pair.
store.set('fana-cumik_prog_komikcast_c1', '{oops');
ok('corrupt progress -> null', getChapterProgress('komikcast', 'c1') === null);
saveChapterProgress('komikcast', 'c1', { pageIndex: 7, scrollY: 1234, totalPages: 40 });
const p = getChapterProgress('komikcast', 'c1');
ok(
	'progress roundtrip',
	p?.pageIndex === 7 && p?.totalPages === 40 && (p?.timestamp ?? 0) > 0,
	JSON.stringify(p)
);

console.log(fail === 0 ? '\nALL PASS' : `\n${fail} FAILED`);
process.exit(fail === 0 ? 0 : 1);
