<script lang="ts">
	import CatPawLoader from './CatPawLoader.svelte';
	import { BookOpen } from 'lucide-svelte';

	let {
		src = '',
		fallback = '',
		alt = '',
		aspectRatio = 'aspect-[2/3]',
		class: className = '',
		containerClass = '',
		imgClass = ''
	}: {
		src?: string;
		fallback?: string;
		alt?: string;
		aspectRatio?: string;
		class?: string;
		containerClass?: string;
		imgClass?: string;
	} = $props();

	let loadedSrc = $state<string | null>(null);
	let errorSrc = $state<string | null>(null);
	let usedFallback = $state(false);

	// /api/proxy is only tried after the direct URL failed.
	let currentSrc = $derived(usedFallback && fallback ? fallback : src);
	let loaded = $derived(currentSrc !== '' && loadedSrc === currentSrc);
	let error = $derived(currentSrc === '' || errorSrc === currentSrc);

	function handleLoad() {
		loadedSrc = currentSrc;
	}

	function handleError() {
		if (fallback && !usedFallback) {
			usedFallback = true;
			return;
		}
		errorSrc = currentSrc;
	}
</script>

<div
	class="{aspectRatio} relative flex items-center justify-center overflow-hidden rounded-lg border border-zinc-800/40 bg-zinc-900/90 {className} {containerClass}"
>
	{#if error}
		<div class="flex flex-col items-center justify-center gap-1 p-2 text-center text-zinc-600">
			<BookOpen class="h-8 w-8 opacity-40" />
			<span class="text-[10px] text-zinc-500">No Cover</span>
		</div>
	{:else}
		<!-- Cat Paw Loader while image is loading -->
		{#if !loaded}
			<div class="absolute inset-0 z-10 flex items-center justify-center bg-zinc-900/95">
				<CatPawLoader size="sm" />
			</div>
		{/if}

		<!-- The Cover Image -->
		<img
			src={currentSrc}
			{alt}
			loading="lazy"
			referrerpolicy="no-referrer"
			onload={handleLoad}
			onerror={handleError}
			class="h-full w-full object-cover transition-all duration-300 {loaded
				? 'scale-100 opacity-100'
				: 'scale-95 opacity-0'} {imgClass}"
		/>
	{/if}

	<!-- Hover shadow overlay -->
	<div
		class="pointer-events-none absolute inset-0 z-20 bg-gradient-to-t from-black/80 via-transparent opacity-0 transition-opacity group-hover:opacity-100"
	></div>
</div>
