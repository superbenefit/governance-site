/**
 * The live data a body page (/community/, /dao/, /general-circle/) renders
 * from. Each page loads it in its own frontmatter and calls `cachePage()`
 * there, because caching set inside a component is applied after the
 * response headers have been sent.
 */
import { getLiveCollection } from 'astro:content';

export async function loadBodyPageData() {
	return Promise.all([getLiveCollection('bodies'), getLiveCollection('proposals'), getLiveCollection('members'), getLiveCollection('cells')]);
}

export type BodyPageData = Awaited<ReturnType<typeof loadBodyPageData>>;
