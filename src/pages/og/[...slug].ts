/**
 * The link preview images, 1200 by 630 PNGs drawn at build time with
 * astro-og-canvas, as in Starlight's recipe for Open Graph images
 * (https://hideoo.dev/notes/starlight-og-images, listed at
 * https://starlight.astro.build/resources/community-content/). Which pages
 * have one, and their text, is in src/site/og.ts.
 *
 * The design: the black ground with the site's red, orange, gold and green
 * band along the bottom (src/assets/og/background.png), the SuperBenefit
 * Governance lockup at the top (src/assets/og/lockup.png; the home page shows
 * only the icon, because its title is the site's name), the title in Playfair
 * Display and one gold line in Inter, the site's two fonts.
 *
 * astro-og-canvas reads files with Node, so the Cloudflare adapter
 * prerenders pages in Node (`prerenderEnvironment: 'node'` in
 * astro.config.mjs).
 */
import { getCollection } from 'astro:content';
import { OGImageRoute } from 'astro-og-canvas';
import { HOME_DESCRIPTION, SITE_NAME, bodyTexts, documentLine, proposalKey, proposalText, type PreviewText } from '../../site/og.ts';
import { documentId } from '../../site/docs.ts';

interface Page extends PreviewText {
	home?: boolean;
}

const CREAM: [number, number, number] = [237, 221, 200];
const CREAM_LIGHT: [number, number, number] = [245, 237, 224];
const GOLD: [number, number, number] = [212, 168, 67];

const pages: Record<string, Page> = {
	index: {
		title: SITE_NAME,
		line: HOME_DESCRIPTION,
		home: true,
	},
};
for (const { key, text } of bodyTexts()) pages[key] = text;
for (const entry of await getCollection('docs')) {
	if (entry.data.path === 'index.md') continue;
	pages[documentId(entry.data.path)] = { title: entry.data.title, line: documentLine(entry.data.path) };
}
for (const entry of await getCollection('proposalList')) pages[proposalKey(entry.id)] = proposalText(entry.id, entry.data);

export const { getStaticPaths, GET } = await OGImageRoute({
	pages,
	getImageOptions: (_key, page: Page) => ({
		title: page.title,
		description: page.line,
		bgImage: { path: './src/assets/og/background.png' },
		logo: page.home ? { path: './src/assets/og/icon.png', size: [120] } : { path: './src/assets/og/lockup.png', size: [544] },
		padding: 64,
		font: {
			title: { families: ['Playfair Display'], weight: 'Black', size: page.home ? 84 : 68, lineHeight: 1.1, color: CREAM_LIGHT },
			description: page.home
				? { families: ['Inter'], weight: 'Normal', size: 34, lineHeight: 1.35, color: CREAM }
				: { families: ['Inter'], weight: 'SemiBold', size: 32, lineHeight: 1.35, color: GOLD },
		},
		fonts: [
			'https://api.fontsource.org/v1/fonts/playfair-display/latin-900-normal.ttf',
			'https://api.fontsource.org/v1/fonts/inter/latin-400-normal.ttf',
			'https://api.fontsource.org/v1/fonts/inter/latin-600-normal.ttf',
		],
	}),
});
