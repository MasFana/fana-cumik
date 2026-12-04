<script lang="ts">
	import { SITE } from '$lib/seo';
	let {
		title,
		description = '',
		image = '',
		canonical = '',
		type = 'website',
		noindex = false
	}: {
		title: string;
		description?: string;
		image?: string;
		canonical?: string;
		type?: string;
		noindex?: boolean;
	} = $props();
	const url = $derived(SITE + canonical);
</script>

<svelte:head>
	<title>{title}</title>
	{#if description}
		<meta name="description" content={description} />
	{/if}
	{#if noindex}
		<meta name="robots" content="noindex, follow" />
	{:else}
		<link rel="canonical" href={url} />
	{/if}
	<meta property="og:site_name" content="FanaCumik" />
	<meta property="og:title" content={title} />
	<meta property="og:url" content={url} />
	<meta property="og:type" content={type} />
	{#if description}
		<meta property="og:description" content={description} />
	{/if}
	{#if image}
		<meta property="og:image" content={image} />
	{/if}
	<meta name="twitter:card" content={image ? 'summary_large_image' : 'summary'} />
</svelte:head>
