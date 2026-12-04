<script lang="ts">
	import type { PageData } from './$types';
	import { goto } from '$app/navigation';
	import { page } from '$app/stores';
	import { onMount } from 'svelte';
	import {
		Search,
		ChevronLeft,
		ChevronRight,
		Github,
		Star,
		AlertCircle,
		RefreshCw
	} from 'lucide-svelte';
	import { getImpl, setImpl } from '$lib/stores/impl';
	import CatPawLoader from '$lib/components/CatPawLoader.svelte';
	import MangaCover from '$lib/components/MangaCover.svelte';
	import Seo from '$lib/components/Seo.svelte';
	import { proxyImage } from '$lib/images';
	const { data }: { data: PageData } = $props();
	let { mangas, sources, currentSource, currentPage, searchQuery, error } = $derived(data);
	const activeSourceName = $derived(sources.find((s) => s.id === currentSource)?.name ?? 'Manga');

	let searchInput = $derived(searchQuery || '');

	let loading = $state(false);

	// Check for stored impl on mount and redirect if on root
	onMount(() => {
		const urlParams = new URLSearchParams($page.url.search);
		const hasSourceParam = urlParams.has('source');

		if (!hasSourceParam) {
			const storedImpl = getImpl();
			if (storedImpl && storedImpl !== currentSource) {
				goto(`/?source=${storedImpl}`);
				return;
			}
		}

		// Save current source as impl if it's different
		if (currentSource && currentSource !== getImpl()) {
			setImpl(currentSource);
		}
	});

	function handleSearch(e: SubmitEvent) {
		e.preventDefault();
		loading = true;
		const params = new URLSearchParams();
		params.set('source', currentSource);
		if (searchInput) params.set('q', searchInput);
		goto(`/?${params.toString()}`).finally(() => (loading = false));
	}

	function handleSourceChange(e: Event) {
		const select = e.target as HTMLSelectElement;
		loading = true;
		// Save the new source as the current impl
		setImpl(select.value);
		goto(`/?source=${select.value}`).finally(() => (loading = false));
	}

	function goToPage(pageNum: number) {
		const params = new URLSearchParams();
		params.set('source', currentSource);
		params.set('page', String(pageNum));
		goto(`/?${params.toString()}`);
	}

	function retryLoad() {
		loading = true;
		goto(`/?source=${currentSource}&page=${currentPage}`).finally(() => (loading = false));
	}
</script>

<Seo
	title={`${activeSourceName} — Latest Manga | FanaCumik`}
	description={`Latest chapters from ${activeSourceName}, updated daily. Read manga and webtoons free in your browser.`}
	canonical={$page.url.pathname + $page.url.search}
/>

<div class="mx-auto max-w-7xl px-4 py-6 pb-24 sm:pb-6">
	<!-- Error Banner -->
	{#if error}
		<div
			class="mb-6 flex items-center gap-3 rounded-lg border border-red-700/50 bg-red-900/30 p-4 text-red-300"
		>
			<AlertCircle class="h-5 w-5 flex-shrink-0" />
			<div class="flex-1">
				<p class="font-medium">{error}</p>
				<p class="mt-1 text-sm text-red-400/80">Try selecting a different source below or retry.</p>
			</div>
			<div class="flex gap-2">
				<select
					value={currentSource}
					onchange={handleSourceChange}
					class="cursor-pointer rounded-lg border border-red-700 bg-red-900/50 px-3 py-2 text-sm text-white focus:ring-1 focus:ring-red-500 focus:outline-none"
				>
					{#each sources as source}
						<option value={source.id}>{source.name}</option>
					{/each}
				</select>
				<button
					onclick={retryLoad}
					disabled={loading}
					class="flex items-center gap-1 rounded-lg bg-[var(--color-primary)] px-3 py-2 text-sm font-medium transition-colors hover:opacity-90 disabled:opacity-50"
				>
					{#if loading}
						<CatPawLoader size="xs" />
					{:else}
						<RefreshCw class="h-4 w-4" />
						Retry
					{/if}
				</button>
			</div>
		</div>
	{/if}

	<!-- Header -->
	<div class="mb-6">
		<h1
			class="bg-gradient-to-r from-[var(--color-primary)] to-[var(--color-accent)] bg-clip-text text-2xl font-bold text-transparent sm:text-3xl"
		>
			Browse
		</h1>

		<!-- Filters -->
		<div class="mt-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
			<select
				value={currentSource}
				onchange={handleSourceChange}
				class="w-full cursor-pointer rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2.5 text-base focus:ring-1 focus:ring-violet-500 focus:outline-none sm:w-auto sm:text-sm"
			>
				{#each sources as source}
					<option value={source.id}>{source.name}</option>
				{/each}
			</select>

			<form class="flex w-full gap-2 sm:max-w-md sm:flex-1" onsubmit={handleSearch}>
				<div class="relative flex-1">
					<Search class="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-500" />
					<input
						type="text"
						placeholder="Search manga..."
						bind:value={searchInput}
						class="w-full rounded-lg border border-zinc-800 bg-zinc-900 py-2.5 pr-4 pl-9 text-base placeholder:text-zinc-600 focus:ring-1 focus:ring-[var(--color-primary)] focus:outline-none sm:text-sm"
					/>
				</div>
				<button
					type="submit"
					disabled={loading}
					class="rounded-lg bg-[var(--color-primary)] px-4 py-2.5 text-sm font-medium transition-colors hover:opacity-90 disabled:opacity-50"
				>
					{#if loading}
						<CatPawLoader size="xs" />
					{:else}
						Search
					{/if}
				</button>
			</form>
		</div>
	</div>

	<!-- Search Results Info -->
	{#if searchQuery}
		<p class="mb-4 text-sm text-zinc-500">
			Results for "<span class="text-zinc-300">{searchQuery}</span>"
			<a href="/?source={currentSource}" class="ml-2 text-[var(--color-primary)] hover:underline"
				>Clear</a
			>
		</p>
	{/if}

	<!-- Empty state -->
	{#if mangas.length === 0}
		<div class="py-20 text-center text-zinc-500">
			<p>No manga found.</p>
			{#if error}
				<p class="mt-2">Try a different source or search term.</p>
			{/if}
		</div>
	{:else}
		<!-- Manga Grid -->
		<div
			class="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6"
		>
			{#each mangas as manga (`${manga.sourceId}:${manga.id}`)}
				<a href="/manga/{manga.sourceId}{manga.id}" class="group block">
					<MangaCover
						src={manga.cover}
						fallback={proxyImage(manga.cover, currentSource)}
						alt={manga.title}
					/>
					<h3
						class="mt-2 line-clamp-2 text-sm font-medium text-zinc-300 transition-colors group-hover:text-white"
					>
						{manga.title}
					</h3>
				</a>
			{/each}
		</div>

		<!-- Pagination -->
		{#if !searchQuery}
			<div class="mt-8 flex items-center justify-center gap-4 border-t border-zinc-800/50 pt-6">
				<button
					onclick={() => goToPage(currentPage - 1)}
					disabled={currentPage <= 1}
					class="flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-4 py-2 text-sm transition-colors hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-30"
				>
					<ChevronLeft class="h-4 w-4" />
					Previous
				</button>

				<span class="text-sm text-zinc-500">
					Page <span class="font-medium text-white">{currentPage}</span>
				</span>

				<button
					onclick={() => goToPage(currentPage + 1)}
					class="flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-4 py-2 text-sm transition-colors hover:bg-zinc-800"
				>
					Next
					<ChevronRight class="h-4 w-4" />
				</button>
			</div>
		{/if}
	{/if}
</div>

<!-- Floating Star Repo FAB -->
<a
	href="https://github.com/MasFana/fana-cumik"
	target="_blank"
	rel="noreferrer"
	class="group fixed right-4 bottom-4 z-40 flex items-center gap-0 overflow-hidden rounded-full border border-zinc-800 bg-zinc-900/90 p-1.5 shadow-lg backdrop-blur-xl transition-all duration-500 hover:-translate-y-1 hover:border-[var(--color-primary)]/50 hover:shadow-[0_0_30px_-5px_var(--color-primary)] sm:right-6 sm:bottom-6 sm:gap-2 sm:pr-4"
>
	<!-- Continuous Shine Effect -->
	<div
		class="shine-effect pointer-events-none absolute top-0 bottom-0 left-0 z-10 w-24 skew-x-[-25deg] bg-gradient-to-r from-transparent via-white/10 to-transparent"
	></div>

	<!-- Icon Circle with Morphing Effect -->
	<div
		class="relative z-20 flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-zinc-700 bg-gradient-to-br from-zinc-800 to-zinc-950 transition-colors duration-500 group-hover:border-[var(--color-primary)]"
	>
		<!-- Glow behind icon -->
		<div
			class="absolute inset-0 bg-(--color-primary) opacity-0 transition-opacity duration-500 group-hover:opacity-20"
		></div>

		<Github
			class="absolute h-4 w-4 text-zinc-400 transition-all duration-300 group-hover:scale-0 group-hover:opacity-0"
		/>
		<Star
			class="absolute h-4 w-4 scale-0 rotate-[-180deg] fill-[var(--color-accent)] text-(--color-accent) opacity-0 transition-all duration-500 group-hover:scale-100 group-hover:rotate-0 group-hover:opacity-100"
		/>
	</div>

	<!-- Text Section -->
	<div
		class="relative z-20 h-5 w-0 overflow-hidden opacity-0 transition-all duration-500 sm:w-20 sm:opacity-100"
	>
		<span
			class="absolute top-0 left-0 flex h-full items-center bg-gradient-to-r from-[var(--color-primary)] to-[var(--color-accent)] bg-clip-text text-sm font-bold whitespace-nowrap text-transparent transition-transform duration-300 group-hover:-translate-y-full"
			>Star Repo</span
		>
		<span
			class="absolute top-0 left-0 flex h-full translate-y-full items-center text-sm font-bold whitespace-nowrap text-zinc-200 transition-transform duration-300 group-hover:translate-y-0"
			>FanaCumik</span
		>
	</div>
</a>
