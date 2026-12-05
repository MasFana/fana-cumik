<script lang="ts">
	import type { PageData } from './$types';
	import { page } from '$app/stores';
	import { Library, ExternalLink } from 'lucide-svelte';
	import Seo from '$lib/components/Seo.svelte';

	const { data }: { data: PageData } = $props();
</script>

<Seo
	title="Manga Sources | FanaCumik"
	description={`Read manga online from ${data.sources.length} sources: ${data.sources.map((s) => s.name).join(', ')}.`}
	canonical={$page.url.pathname}
/>

<div class="mx-auto max-w-2xl px-4 py-6">
	<h1
		class="mb-2 bg-gradient-to-r from-[var(--color-primary)] to-[var(--color-accent)] bg-clip-text text-2xl font-bold text-transparent sm:text-3xl"
	>
		Sources
	</h1>
	<p class="mb-6 text-sm text-zinc-500">Available manga sources</p>

	<div class="space-y-3">
		{#each data.sources as source (source.id)}
			<a
				href="/?source={source.id}"
				class="group flex items-center gap-4 rounded-xl border border-zinc-800/50 bg-zinc-900/50 p-4 transition-all hover:border-[var(--color-primary)]/30"
			>
				<div
					class="flex h-12 w-12 items-center justify-center rounded-lg bg-gradient-to-br from-[var(--color-primary)] to-[var(--color-accent)]"
				>
					<Library class="h-5 w-5 text-white" />
				</div>

				<div class="min-w-0 flex-1">
					<h2
						class="font-semibold text-white transition-colors group-hover:text-[var(--color-primary)]"
					>
						{source.name}
					</h2>
					<p class="truncate text-xs text-zinc-500">{source.baseUrl}</p>
				</div>

				<ExternalLink
					class="h-4 w-4 text-zinc-600 transition-colors group-hover:text-[var(--color-primary)]"
				/>
			</a>
		{/each}
	</div>

	{#if data.sources.length === 0}
		<div class="py-20 text-center text-zinc-500">No sources available.</div>
	{/if}
</div>
