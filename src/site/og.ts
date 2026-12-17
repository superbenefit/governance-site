/**
 * The link preview images (Open Graph images): which pages have one, where it
 * is served, and the text it shows. src/pages/og/[...slug].ts draws them at
 * build time, and src/layouts/Base.astro names a page's image in its head.
 *
 * - The home page: /og/index.png, with the site's name alone. Pages without an
 *   image of their own use it.
 * - Each governance document: /og/<its entry id>.png, with its kind and the
 *   body it belongs to.
 * - The three featured bodies' pages: /og/community.png and so on, with the
 *   body's name alone.
 * - Each proposal as of the build: /og/proposals/<slug>.png, with its number
 *   and body. Status is left out: it changes between builds.
 *
 * An image carries no description. The text beside it already shows the page's
 * description, so a line on the image only adds what that text doesn't say.
 */
import { LEGACY_LABEL, titleOf } from '../governance/proposals.ts';
import { SITE_BODIES, siteBodyOf } from './bodies.ts';
import { docKind } from './docs.ts';
import { docSection } from './nav.ts';

/** The site's name: the browser tab title and the home page's preview title. */
export const SITE_NAME = 'SuperBenefit Governance';

/** The home page's description, in its head. */
export const HOME_DESCRIPTION = "SuperBenefit's governance records: our governing bodies, proposals, members, agreements and policies.";

/** The image of the home page, and of every page without its own. */
export const SITE_IMAGE = '/og/index.png';

/** The text of one image: a title and, for some, one line under it. */
export interface PreviewText {
	title: string;
	line?: string;
}

/** The path of the image with this key: `/og/<key>.png`. */
export function previewImage(key: string): string {
	return `/og/${key}.png`;
}

/** The image key of a proposal: `proposals/GCP-1`. */
export function proposalKey(slug: string): string {
	return `proposals/${slug}`;
}

const SEPARATOR = '  ·  ';

/** `Policy  ·  SuperBenefit Community`, or the kind alone for a document no single body owns. */
export function documentLine(path: string): string {
	const section = docSection(path);
	const body = SITE_BODIES.find((b) => b.featured && b.section === section);
	return body ? [docKind(path), body.name].join(SEPARATOR) : docKind(path);
}

/** `GCP-1  ·  General Circle`, `14-L  ·  Legacy (Snapshot)`, or the number alone for a body the site doesn't know. */
export function proposalText(slug: string, proposal: { name?: string; body?: string; source: string }): PreviewText {
	const body = proposal.source === 'snapshot' ? LEGACY_LABEL : siteBodyOf(proposal.body, [])?.name;
	return { title: titleOf(proposal), line: body ? [slug, body].join(SEPARATOR) : slug };
}

/** The featured bodies, each with its page's image key (`community`) and text. */
export function bodyTexts(): { key: string; text: PreviewText }[] {
	return SITE_BODIES.filter((b) => b.featured).map((b) => ({ key: b.key, text: { title: b.name } }));
}
