<script lang="ts">
	import type { PageData } from './$types';
	import { BookOpen, User, Clock, Tag, ChevronRight, ArrowRight } from 'lucide-svelte';
	import { getLastRead } from '$lib/stores/history';
	import { page } from '$app/stores';
	import MangaCover from '$lib/components/MangaCover.svelte';
	import Seo from '$lib/components/Seo.svelte';
	import { proxyImage } from '$lib/images';

	const { data }: { data: PageData } = $props();
	let { manga, source } = $derived(data);

	// Check if user has reading history for this manga
	let lastRead = $derived(getLastRead(manga.id));
</script>

<Seo
	title={`${manga.title} | FanaCumik`}
	description={manga.description?.slice(0, 160) ||
		`Read ${manga.title} online. Chapter list, latest updates and free reading at FanaCumik.`}
	image={manga.cover}
	type="book"
	canonical={$page.url.pathname}
/>

<div class="mx-auto max-w-5xl px-4 py-5 sm:py-6">
	<!-- Header: cover beside the facts on phones, wider block on desktop -->
	<div class="mb-5 flex gap-4 sm:mb-8 sm:gap-6">
		<div class="shrink-0">
			<MangaCover
				src={manga.cover}
				fallback={proxyImage(manga.cover, source)}
				alt="{manga.title} Cover"
				containerClass="w-28 sm:w-40 md:w-48 rounded-xl shadow-lg"
			/>
		</div>

		<div class="min-w-0 flex-1">
			<h1 class="mb-2 text-lg leading-tight font-bold text-white sm:text-2xl md:text-3xl">
				{manga.title}
			</h1>

			<!-- Meta -->
			<div
				class="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400 sm:text-sm"
			>
				{#if manga.authors?.length}
					<span class="flex min-w-0 items-center gap-1">
						<User class="h-3.5 w-3.5 shrink-0" />
						<span class="truncate">{manga.authors.join(', ')}</span>
					</span>
				{/if}
				<span
					class="flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium sm:text-xs {manga.status ===
					'Ongoing'
						? 'bg-emerald-500/20 text-emerald-400'
						: 'bg-zinc-700/50 text-zinc-400'}"
				>
					<Clock class="h-3 w-3" />
					{manga.status}
				</span>
			</div>

			<!-- Genres -->
			{#if manga.genres?.length}
				<div class="mb-3 flex flex-wrap gap-1.5">
					{#each manga.genres as genre}
						<span
							class="flex items-center gap-1 rounded-full border border-[var(--color-primary)]/20 bg-[var(--color-primary)]/10 px-2 py-0.5 text-[11px] text-[var(--color-primary)] sm:text-xs"
						>
							<Tag class="h-3 w-3" />
							{genre}
						</span>
					{/each}
				</div>
			{/if}

			<!-- Reading action -->
			{#if lastRead}
				<a
					href="/read/{source}{lastRead.chapterId}"
					class="flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--color-primary)] px-4 py-2.5 text-sm font-medium transition-colors hover:opacity-90 active:scale-[0.98] sm:inline-flex sm:w-auto sm:px-6 sm:py-3 sm:text-base"
				>
					<BookOpen class="h-4 w-4 shrink-0 sm:h-5 sm:w-5" />
					<span class="truncate">Continue: {lastRead.chapterTitle}</span>
				</a>
			{:else if manga.chapters?.length}
				<a
					href="/read/{source}{manga.chapters[manga.chapters.length - 1].id}"
					class="flex w-full items-center justify-center gap-2 rounded-xl border border-zinc-700 bg-zinc-800 px-4 py-2.5 text-sm font-medium transition-colors hover:bg-zinc-700 active:scale-[0.98] sm:inline-flex sm:w-auto sm:px-6 sm:py-3 sm:text-base"
				>
					<BookOpen class="h-4 w-4 shrink-0 sm:h-5 sm:w-5" />
					Start from Chapter 1
					<ArrowRight class="h-4 w-4 shrink-0" />
				</a>
			{/if}
		</div>
	</div>

	<!-- Synopsis -->
	{#if manga.description}
		<p class="mb-6 max-w-3xl text-sm leading-relaxed text-zinc-300 sm:mb-8 sm:text-base">
			{manga.description}
		</p>
	{/if}

	<!-- Chapters -->
	<div>
		<h2 class="mb-3 flex items-center gap-2 text-base font-semibold text-white sm:text-lg">
			<BookOpen class="h-4 w-4 text-[var(--color-primary)] sm:h-5 sm:w-5" />
			Chapters
			<span class="text-sm font-normal text-zinc-500">({manga.chapters?.length || 0})</span>
		</h2>

		{#if manga.chapters?.length}
			<div class="space-y-1">
				{#each manga.chapters as chapter}
					<a
						href="/read/{source}{chapter.id}"
						class="group flex min-h-11 items-center gap-2 rounded-xl border border-zinc-800/50 bg-zinc-900/50 px-3 py-2.5 transition-colors hover:bg-zinc-800/50 active:bg-zinc-800 sm:px-4"
					>
						<span
							class="min-w-0 flex-1 truncate text-sm text-zinc-300 transition-colors group-hover:text-white"
						>
							{chapter.title}
						</span>
						{#if chapter.date}
							<span class="shrink-0 text-[11px] text-zinc-500 tabular-nums sm:text-xs"
								>{chapter.date}</span
							>
						{/if}
						<ChevronRight
							class="h-4 w-4 shrink-0 text-zinc-600 transition-colors group-hover:text-[var(--color-primary)]"
						/>
					</a>
				{/each}
			</div>
		{:else}
			<p class="py-10 text-center text-zinc-500">No chapters available.</p>
		{/if}
	</div>
</div>

<style>
	/* Tap feedback only — sizes come from Tailwind, so nothing here can break the layout. */
	a {
		-webkit-tap-highlight-color: transparent;
	}

	.space-y-1 > a:active {
		transform: scale(0.99);
	}
</style>
