<script lang="ts">
	import { page } from '$app/stores';
	import { ArrowLeft, Home, RefreshCw, Library } from 'lucide-svelte';

	const status = $derived($page.status);
	const message = $derived($page.error?.message ?? '');
</script>

<svelte:head>
	<title>Error {status} | FanaCumik</title>
	<meta name="robots" content="noindex, follow" />
</svelte:head>

<div class="flex min-h-screen items-center justify-center bg-zinc-950 px-4">
	<div class="animate-fade-in max-w-md text-center">
		{#if status === 404}
			<svg
				class="mx-auto mb-4 h-24 w-24 text-zinc-600"
				fill="none"
				stroke="currentColor"
				viewBox="0 0 24 24"
				stroke-width="1.5"
			>
				<path
					stroke-linecap="round"
					stroke-linejoin="round"
					d="M9.172 16.172a4 4 0 015.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
				/>
			</svg>
			<h1 class="mb-2 text-3xl font-bold text-white">Chapter Not Found</h1>
			<p class="mb-6 text-zinc-400">
				{message || "The chapter you're looking for doesn't exist or has been removed."}
			</p>
			<div class="mb-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
				<a
					href="/"
					class="flex items-center gap-2 rounded-xl bg-[var(--color-primary)] px-6 py-3 text-base font-medium shadow-[var(--color-primary)]/20 shadow-lg transition-colors hover:opacity-90 active:scale-[0.98]"
				>
					<Home class="h-5 w-5" />
					Go Home
				</a>
				<a
					href="/sources"
					class="flex items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-800 px-6 py-3 text-base font-medium transition-colors hover:bg-zinc-700 active:scale-[0.98]"
				>
					<Library class="h-5 w-5" />
					Browse Sources
				</a>
			</div>
		{:else if status === 500}
			<svg
				class="mx-auto mb-4 h-24 w-24 text-red-500"
				fill="none"
				stroke="currentColor"
				viewBox="0 0 24 24"
				stroke-width="1.5"
			>
				<path
					stroke-linecap="round"
					stroke-linejoin="round"
					d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z"
				/>
			</svg>
			<h1 class="mb-2 text-3xl font-bold text-white">Server Error</h1>
			<p class="mb-6 text-zinc-400">
				Something went wrong on our end. The source may be temporarily unavailable.
			</p>
			<div class="mb-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
				<button
					on:click={() => window.history.back()}
					class="flex items-center gap-2 rounded-xl bg-[var(--color-primary)] px-6 py-3 text-base font-medium shadow-[var(--color-primary)]/20 shadow-lg transition-colors hover:opacity-90 active:scale-[0.98]"
				>
					<ArrowLeft class="h-5 w-5" />
					Go Back
				</button>
				<button
					on:click={() => window.location.reload()}
					class="flex items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-800 px-6 py-3 text-base font-medium transition-colors hover:bg-zinc-700 active:scale-[0.98]"
				>
					<RefreshCw class="h-5 w-5" />
					Retry
				</button>
			</div>
			<div class="flex flex-col items-center justify-center gap-3 sm:flex-row">
				<a
					href="/"
					class="flex items-center gap-2 rounded-lg bg-zinc-700 px-4 py-2 text-sm transition-colors hover:bg-zinc-600"
				>
					<Home class="h-4 w-4" />
					Home
				</a>
				<a
					href="/sources"
					class="flex items-center gap-2 rounded-lg bg-zinc-700 px-4 py-2 text-sm transition-colors hover:bg-zinc-600"
				>
					<Library class="h-4 w-4" />
					Try Another Source
				</a>
			</div>
		{:else}
			<svg
				class="mx-auto mb-4 h-24 w-24 text-amber-500"
				fill="none"
				stroke="currentColor"
				viewBox="0 0 24 24"
				stroke-width="1.5"
			>
				<path
					stroke-linecap="round"
					stroke-linejoin="round"
					d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z"
				/>
			</svg>
			<h1 class="mb-2 text-3xl font-bold text-white">Error {status}</h1>
			<p class="mb-6 text-zinc-400">{message}</p>
			<div class="flex flex-col items-center justify-center gap-3 sm:flex-row">
				<button
					on:click={() => window.history.back()}
					class="flex items-center gap-2 rounded-xl bg-[var(--color-primary)] px-6 py-3 text-base font-medium shadow-[var(--color-primary)]/20 shadow-lg transition-colors hover:opacity-90 active:scale-[0.98]"
				>
					<ArrowLeft class="h-5 w-5" />
					Go Back
				</button>
				<a
					href="/"
					class="flex items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-800 px-6 py-3 text-base font-medium transition-colors hover:bg-zinc-700 active:scale-[0.98]"
				>
					<Home class="h-5 w-5" />
					Home
				</a>
				<button
					on:click={() => window.location.reload()}
					class="flex items-center gap-2 rounded-lg bg-zinc-700 px-4 py-2 text-sm transition-colors hover:bg-zinc-600"
				>
					<RefreshCw class="h-4 w-4" />
					Retry
				</button>
			</div>
		{/if}

		<p class="mt-6 text-sm text-zinc-500">
			If this persists, try clearing your cache or <a
				href="/"
				class="text-[var(--color-primary)] hover:underline">return home</a
			>
		</p>
	</div>
</div>

<style>
	@keyframes fadeIn {
		from {
			opacity: 0;
			transform: translateY(20px);
		}
		to {
			opacity: 1;
			transform: translateY(0);
		}
	}

	.animate-fade-in {
		animation: fadeIn 0.4s ease-out;
	}

	/* Tap highlight removal */
	* {
		-webkit-tap-highlight-color: transparent;
	}

	/* Better focus states */
	button:focus-visible,
	a:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: 2px;
	}
</style>
