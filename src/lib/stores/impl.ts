import { browser } from '$app/environment';

const STORAGE_KEY = 'fana-cumik_impl';
const COOKIE_NAME = 'fana_impl';
const COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export function getImpl(): string | null {
	if (!browser) return null;
	return localStorage.getItem(STORAGE_KEY);
}

export function setImpl(implId: string): void {
	if (!browser) return;
	localStorage.setItem(STORAGE_KEY, implId);
	document.cookie = `${COOKIE_NAME}=${implId}; Path=/; SameSite=Lax; Max-Age=${COOKIE_MAX_AGE}`;
}
