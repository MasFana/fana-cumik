<script lang="ts">
	import './layout.css';
	import favicon from '$lib/assets/favicon.ico';
	import { BookOpen, Home, Library, History } from 'lucide-svelte';
	import { getHistory } from '$lib/stores/history';
	import { page, navigating } from '$app/stores';

	let { children } = $props();

	// Check if we're on reader page for minimal header
	let isReaderPage = $derived($page.url.pathname.startsWith('/read/'));

	// Top progress bar: same-url navigations must not flash it
	let nav = $derived($navigating);
	let samePath = $derived(nav?.from?.url.pathname === nav?.to?.url.pathname);
	let sameQuery = $derived(nav?.from?.url.search === nav?.to?.url.search);
	let isNavigating = $derived(nav !== null && !(samePath && sameQuery));

	let barWidth = $state(0);
	let barShown = $state(false);
	let hideTimer: ReturnType<typeof setTimeout> | undefined;

	// This effect must depend on isNavigating alone: reading barShown here would make the
	// first tick re-run the effect and cancel the trickle it just started.
	$effect(() => {
		if (!isNavigating) return;
		clearTimeout(hideTimer);
		let tick: ReturnType<typeof setInterval> | undefined;
		let shown = false;
		const show = setTimeout(() => {
			shown = true;
			barShown = true;
			barWidth = 12;
			tick = setInterval(() => {
				barWidth = Math.min(90, barWidth + (90 - barWidth) * 0.18);
			}, 200);
		}, 120);
		return () => {
			clearTimeout(show);
			clearInterval(tick);
			if (!shown) return;
			barWidth = 100;
			hideTimer = setTimeout(() => {
				barShown = false;
				barWidth = 0;
			}, 250);
		};
	});

	// Auto-hide navbar: hide on scroll down, reveal on scroll up
	let hideNav = $state(false);
	let lastY = 0;
	let ticking = false;

	function onScroll() {
		if (ticking) return;
		ticking = true;
		requestAnimationFrame(() => {
			const y = window.scrollY;
			const dy = y - lastY;
			if (y < 80 || dy < -8) hideNav = false;
			else if (dy > 8) hideNav = true;
			lastY = y;
			ticking = false;
		});
	}
	// A new route never opens with the bar hidden
	$effect(() => {
		$page.url.pathname;
		hideNav = false;
		lastY = typeof window !== 'undefined' ? window.scrollY : 0;
	});
</script>

<svelte:window onscroll={onScroll} />

<svelte:head>
	<link rel="icon" href={favicon} />
	<link rel="preconnect" href="https://fonts.googleapis.com" />
	<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="anonymous" />
	<link
		href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap"
		rel="stylesheet"
	/>
</svelte:head>

{#if barShown}
	<div class="nav-progress" style="width: {barWidth}%"></div>
{/if}

<div class="min-h-screen bg-zinc-950 font-[Inter,system-ui,sans-serif] text-zinc-100">
	<!-- Navbar - Hidden on reader pages -->
	{#if !isReaderPage}
		<nav
			class="fixed top-0 right-0 left-0 z-50 border-b border-zinc-800/50 bg-zinc-950/80 backdrop-blur-xl transition-transform duration-300 ease-out will-change-transform {hideNav
				? '-translate-y-full'
				: 'translate-y-0'}"
		>
			<div class="mx-auto max-w-7xl px-4 sm:px-6">
				<div class="flex h-14 items-center justify-between">
					<!-- Logo -->
					<a href="/" class="group flex items-center gap-2 text-lg font-bold">
						<div
							class="rounded-lg bg-gradient-to-br from-[var(--color-primary)] to-[var(--color-accent)] p-1.5 transition-all group-hover:shadow-[var(--color-primary)]/25 group-hover:shadow-lg"
						>
							<BookOpen class="h-4 w-4 text-white" />
						</div>
						<span
							class="bg-gradient-to-r from-[var(--color-primary)] to-[var(--color-accent)] bg-clip-text text-transparent"
							>FanaCumik</span
						>
					</a>

					<!-- Nav Links -->
					<div class="flex items-center gap-1">
						<a
							href="/"
							class="flex min-h-11 items-center justify-center gap-2 rounded-lg px-2.5 text-sm text-zinc-400 transition-all hover:bg-zinc-800/50 hover:text-white sm:px-3"
						>
							<Home class="h-4 w-4" />
							<span class="hidden sm:inline">Browse</span>
						</a>
						<a
							href="/sources"
							class="flex min-h-11 items-center justify-center gap-2 rounded-lg px-2.5 text-sm text-zinc-400 transition-all hover:bg-zinc-800/50 hover:text-white sm:px-3"
						>
							<Library class="h-4 w-4" />
							<span class="hidden sm:inline">Sources</span>
						</a>
						<a
							href="/history"
							class="flex min-h-11 items-center justify-center gap-2 rounded-lg px-2.5 text-sm text-zinc-400 transition-all hover:bg-zinc-800/50 hover:text-white sm:px-3"
						>
							<History class="h-4 w-4" />
							<span class="hidden sm:inline">History</span>
						</a>
					</div>
				</div>
			</div>
		</nav>
	{/if}

	<!-- Main Content -->
	<main class={isReaderPage ? '' : 'pt-14'}>
		{@render children()}
	</main>

	<!-- Footer - Hidden on reader -->
	{#if !isReaderPage}
		<footer class="mt-auto border-t border-zinc-800/50 py-6 text-center text-xs text-zinc-500">
			FanaCumik - Manga Reader
		</footer>
	{/if}
</div>

<style>
	.nav-progress {
		position: fixed;
		top: 0;
		left: 0;
		height: 2px;
		z-index: 100;
		pointer-events: none;
		background: linear-gradient(to right, var(--color-primary), var(--color-accent));
		box-shadow: 0 0 8px var(--color-primary);
		transition: width 0.2s ease-out;
	}

	@media (prefers-reduced-motion: reduce) {
		.nav-progress {
			transition: none;
		}
	}
</style>
