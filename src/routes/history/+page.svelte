<script lang="ts">
	import { onMount } from 'svelte';
	import { History, Trash2, Clock, ChevronRight } from 'lucide-svelte';
	import {
		getHistory,
		clearHistory,
		removeFromHistory,
		type ReadingEntry
	} from '$lib/stores/history';
	import MangaCover from '$lib/components/MangaCover.svelte';
	import Seo from '$lib/components/Seo.svelte';
	import { proxyImage } from '$lib/images';

	let history = $state<ReadingEntry[]>([]);

	onMount(() => {
		history = getHistory();
	});

	function handleClear() {
		if (confirm('Clear all reading history?')) {
			clearHistory();
			history = [];
		}
	}

	function handleRemove(mangaId: string) {
		removeFromHistory(mangaId);
		history = getHistory();
	}

	function formatTime(timestamp: number): string {
		const diff = Date.now() - timestamp;
		const minutes = Math.floor(diff / 60000);
		const hours = Math.floor(diff / 3600000);
		const days = Math.floor(diff / 86400000);

		if (days > 0) return `${days}d ago`;
		if (hours > 0) return `${hours}h ago`;
		if (minutes > 0) return `${minutes}m ago`;
		return 'Just now';
	}
</script>

<Seo title="Reading History | FanaCumik" noindex />

<div class="mx-auto max-w-3xl px-4 py-5 sm:py-6">
	<div class="mb-6 flex items-center justify-between">
		<div>
			<h1 class="text-2xl font-bold text-[var(--color-primary)] sm:text-3xl">Reading History</h1>
			<p class="mt-1 text-sm text-zinc-500">{history.length} entries</p>
		</div>

		{#if history.length > 0}
			<button
				onclick={handleClear}
				class="flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm text-red-400 transition-colors hover:bg-red-400/10 hover:text-red-300"
			>
				<Trash2 class="h-4 w-4" />
				Clear All
			</button>
		{/if}
	</div>

	{#if history.length === 0}
		<div class="py-20 text-center">
			<History class="mx-auto mb-4 h-12 w-12 text-zinc-700" />
			<p class="text-zinc-500">No reading history yet.</p>
			<p class="mt-1 text-sm text-zinc-600">Start reading to track your progress.</p>
		</div>
	{:else}
		<div class="space-y-2">
			{#each history as entry (entry.mangaId)}
				<div
					class="group flex items-center gap-3 rounded-xl border border-zinc-800/50 bg-zinc-900/50 p-2.5 sm:gap-4 sm:p-3"
				>
					<!-- Cover -->
					<a href="/manga/{entry.sourceId}{entry.mangaId}" class="shrink-0">
						<MangaCover
							src={entry.cover}
							fallback={proxyImage(entry.cover, entry.sourceId)}
							alt={entry.mangaTitle}
							containerClass="w-12 h-[4.5rem] sm:w-14 sm:h-20"
						/>
					</a>

					<!-- Info -->
					<div class="min-w-0 flex-1">
						<a
							href="/manga/{entry.sourceId}{entry.mangaId}"
							class="line-clamp-1 font-medium text-zinc-300 transition-colors hover:text-white"
						>
							{entry.mangaTitle}
						</a>
						<a
							href="/read/{entry.sourceId}{entry.chapterId}"
							class="line-clamp-1 text-sm text-[var(--color-primary)] transition-colors hover:opacity-80"
						>
							{entry.chapterTitle}
						</a>
						<div class="mt-1 flex items-center gap-1 text-xs text-zinc-600">
							<Clock class="h-3 w-3" />
							{formatTime(entry.timestamp)}
						</div>
					</div>

					<!-- Actions -->
					<div class="flex shrink-0 items-center gap-1 sm:gap-2">
						<a
							href="/read/{entry.sourceId}{entry.chapterId}"
							class="flex min-h-11 min-w-11 items-center justify-center rounded-lg bg-[var(--color-primary)] px-3 text-sm font-medium transition-colors hover:opacity-90"
							aria-label="Continue reading {entry.chapterTitle}"
						>
							<span class="hidden sm:inline">Continue</span>
							<ChevronRight class="h-4 w-4 sm:hidden" />
						</a>
						<button
							onclick={() => handleRemove(entry.mangaId)}
							class="flex min-h-11 min-w-11 items-center justify-center text-zinc-600 transition-colors hover:text-red-400 md:opacity-0 md:group-hover:opacity-100"
							aria-label="Remove {entry.mangaTitle} from history"
						>
							<Trash2 class="h-4 w-4" />
						</button>
					</div>
				</div>
			{/each}
		</div>
	{/if}
</div>
