<script lang="ts">
	import { onMount } from 'svelte';
	import CatPawLoader from './CatPawLoader.svelte';
	import { AlertCircle, RefreshCw } from 'lucide-svelte';

	let {
		pageIndex,
		totalPages,
		imageUrl,
		fallbackUrl = '',
		shouldLoad = false,
		isNear = false,
		isCurrent = false,
		onVisible,
		onLoaded,
		onError,
		onRequestImmediate,
		ondblclick
	}: {
		pageIndex: number;
		totalPages: number;
		imageUrl: string;
		fallbackUrl?: string;
		shouldLoad?: boolean;
		isNear?: boolean;
		isCurrent?: boolean;
		onVisible?: (index: number) => void;
		onLoaded?: (index: number) => void;
		onError?: (index: number) => void;
		onRequestImmediate?: (index: number) => void;
		ondblclick?: (e: MouseEvent | TouchEvent) => void;
	} = $props();

	let containerEl: HTMLDivElement | null = $state(null);
	let loaded = $state(false);
	let error = $state(false);
	let retryCount = $state(0);
	let usedFallback = $state(false);

	// The direct URL is used first; /api/proxy only after it failed (hotlink or ISP block).
	let baseUrl = $derived(usedFallback && fallbackUrl ? fallbackUrl : imageUrl);
	let currentSrc = $derived.by(() => {
		if (!shouldLoad) return '';
		if (retryCount > 0) {
			const separator = baseUrl.includes('?') ? '&' : '?';
			return `${baseUrl}${separator}_retry=${retryCount}`;
		}
		return baseUrl;
	});

	onMount(() => {
		if (!containerEl) return;

		// 1. Fast Preload Observer: triggers immediate contiguous expansion if user scrolls near
		const preloadObserver = new IntersectionObserver(
			(entries) => {
				for (const entry of entries) {
					if (entry.isIntersecting) {
						onRequestImmediate?.(pageIndex);
						preloadObserver.disconnect();
					}
				}
			},
			{ rootMargin: '2400px 0px 2400px 0px' }
		);

		preloadObserver.observe(containerEl);

		// 2. Viewport Observer: tracks active page cursor for reading progress
		const viewObserver = new IntersectionObserver(
			(entries) => {
				for (const entry of entries) {
					if (entry.isIntersecting && entry.intersectionRatio >= 0.2) {
						onVisible?.(pageIndex);
					}
				}
			},
			{ threshold: [0.1, 0.2, 0.5] }
		);

		viewObserver.observe(containerEl);

		return () => {
			preloadObserver.disconnect();
			viewObserver.disconnect();
		};
	});

	function handleRetry() {
		error = false;
		loaded = false;
		retryCount++;
		onRequestImmediate?.(pageIndex);
	}

	function handleImageLoad() {
		loaded = true;
		error = false;
		onLoaded?.(pageIndex);
	}

	function handleImageError() {
		if (fallbackUrl && !usedFallback) {
			usedFallback = true;
			return;
		}
		error = true;
		loaded = true;
		onError?.(pageIndex);
	}
</script>

<div
	bind:this={containerEl}
	id="reader-page-{pageIndex}"
	data-page={pageIndex}
	class="reader-page-container relative flex w-full flex-col items-center {!loaded
		? 'min-h-[500px] justify-center bg-zinc-950/40 sm:min-h-[650px]'
		: 'min-h-0'}"
>
	<!-- Loading state with Cat Paw Outline animation. Only near the current page:
	     a 250-image chapter would otherwise ship 250 loader SVGs. -->
	{#if !loaded && !error && isNear}
		<div
			class="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center p-6"
		>
			<CatPawLoader size="lg" text="Halaman {pageIndex + 1} / {totalPages}" />
		</div>
	{/if}

	<!-- Error state with Retry -->
	{#if error}
		<div
			class="z-10 my-12 flex max-w-sm flex-col items-center justify-center gap-3 rounded-2xl border border-red-900/50 bg-zinc-900/80 p-8 text-center shadow-xl"
		>
			<AlertCircle class="h-10 w-10 text-red-400" />
			<div>
				<p class="text-sm font-medium text-white">Gagal memuat halaman {pageIndex + 1}</p>
				<p class="mt-1 text-xs text-zinc-400">Koneksi lambat atau server sumber sibuk</p>
			</div>
			<button
				onclick={handleRetry}
				class="flex items-center gap-2 rounded-lg bg-[var(--color-primary)] px-4 py-2 text-sm font-medium text-white shadow-[var(--color-primary)]/20 shadow-md transition-transform hover:opacity-90 active:scale-95"
			>
				<RefreshCw class="h-4 w-4" />
				Coba Lagi
			</button>
		</div>
	{:else if currentSrc}
		<img
			src={currentSrc}
			alt="Page {pageIndex + 1}"
			loading={isNear || isCurrent ? 'eager' : 'lazy'}
			fetchpriority={isCurrent ? 'high' : isNear ? 'high' : 'low'}
			decoding="async"
			referrerpolicy="no-referrer"
			onload={handleImageLoad}
			onerror={handleImageError}
			class="reader-image transition-opacity duration-300 {loaded ? 'opacity-100' : 'opacity-0'}"
			{ondblclick}
		/>
	{/if}
</div>

<style>
	.reader-page-container {
		margin: 0;
		padding: 0;
		line-height: 0;
		font-size: 0;
	}

	/* Mobile: fill viewport width */
	.reader-image {
		width: 100vw;
		max-width: 100vw;
		height: auto;
		display: block;
		margin: 0;
		padding: 0;
		vertical-align: bottom;
		transition:
			transform 0.2s ease-out,
			opacity 0.3s ease;
		transform-origin: center center;
	}

	/* Desktop: constrained for readability */
	@media (min-width: 769px) {
		.reader-image {
			width: 100%;
			max-width: 800px;
		}
	}
</style>
