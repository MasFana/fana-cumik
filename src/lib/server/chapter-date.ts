/**
 * One label for every source's chapter date, so a list never mixes "30/11/2026" with
 * "21 hours ago" and an ISO timestamp. Sources print three kinds of value: a timestamp,
 * a bare `dd/mm/yyyy` date, and text that is already relative, in English or Indonesian.
 */

/** Minutes in one unit, largest first: the first threshold the value reaches names it. */
const UNITS: [size: number, name: string][] = [
	[525600, 'year'],
	[43800, 'month'],
	[10080, 'week'],
	[1440, 'day'],
	[60, 'hour']
];

const MINUTES: Record<string, number> = {
	minute: 1,
	hour: 60,
	day: 1440,
	week: 10080,
	month: 43800,
	year: 525600,
	// Komikindo prints these in Indonesian.
	menit: 1,
	jam: 60,
	hari: 1440,
	minggu: 10080,
	bulan: 43800,
	tahun: 525600
};

/** The unit words a source may print, English and Indonesian, and their size in minutes. */
const UNIT = 'minute|hour|day|week|month|year|menit|jam|hari|minggu|bulan|tahun';
/** The plain relative text some sources print: "23 minutes", "6 days, 1 hour", "10 bulan yang lalu". */
const RELATIVE = new RegExp(
	`^(?:(\\d+)\\s*(${UNIT})s?)(?:,?\\s*(\\d+)\\s*(${UNIT})s?)?(?:\\s+(?:yang\\s+)?(?:ago|lalu))?$`,
	'i'
);

/** Komiku prints a date only, on the WIB clock. */
const DMY = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;
const WIB = 7 * 3600000;
const DAY = 86400000;

/** The ladder from minutes up to years: "3 days ago", "2 years ago". */
function label(minutes: number, suffix: string): string {
	if (minutes < 1) return 'just now';
	for (const [size, name] of UNITS) {
		if (minutes < size) continue;
		const v = Math.floor(minutes / size);
		return `${v} ${name}${v === 1 ? '' : 's'} ${suffix}`;
	}
	const v = Math.floor(minutes);
	return `${v} minute${minutes < 2 ? '' : 's'} ${suffix}`;
}

/**
 * A relative label for a chapter date. Text that is already relative is converted word
 * for word, in either language, a bare date is counted in whole days, and anything else
 * must be a timestamp.
 * Values that fit none of these are returned unchanged.
 */
export function ago(raw: string, now = Date.now()): string {
	const s = (raw || '').trim();
	const rel = s.match(RELATIVE);
	if (rel) {
		const big = MINUTES[rel[2].toLowerCase()] * +rel[1];
		const small = rel[4] ? MINUTES[rel[4].toLowerCase()] * +rel[3] : 0;
		return label(big + small, 'ago');
	}
	const dmy = s.match(DMY);
	if (dmy) {
		const time = Date.UTC(+dmy[3], +dmy[2] - 1, +dmy[1]);
		// The site's day starts 7 hours before UTC, so shift now onto that clock.
		const days = Math.round((Math.floor((now + WIB) / DAY) * DAY - time) / DAY);
		if (days === 0) return 'today';
		const n = Math.abs(days);
		return `${n} day${n === 1 ? '' : 's'} ${days > 0 ? 'ago' : 'from now'}`;
	}
	// A date or a timestamp starts with a digit. Without that guard the engine reads
	// any stray text ("Chapter 5") as a date and prints a wrong label.
	const time = /^\d/.test(s) ? Date.parse(s) : NaN;
	return Number.isNaN(time)
		? raw
		: label(Math.abs(now - time) / 60000, time > now ? 'from now' : 'ago');
}
