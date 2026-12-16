/**
 * Wording for one proposal's page, as the kit's Proposal and Record screens
 * show it: who decides, the result as bars, and a one-line summary of the
 * votes.
 *
 * Plain erasable TypeScript, so Node's type stripping can load it in tests.
 */
import type { Body, Proposal } from '../loaders/governance.ts';
import { formatToken } from '../governance/describe.ts';
import { formatDecimal, type VoteRow } from '../governance/proposal.ts';
import { VOTING_TOKEN } from './bodies.ts';
import { ipfsUrl } from '../governance/links.ts';

/** `3 of its 6 signers must approve`, `a vote of SPRB token holders`, `each admin can act alone`. */
export function decidedByLine(body: Pick<Body, 'kind' | 'settings'>, memberCount?: number): string {
	if (body.kind === 'tokenVoting') return `a vote of ${VOTING_TOKEN} token holders`;
	if (body.kind === 'admin') return 'each admin can act alone';
	const min = Number(body.settings?.minApprovals);
	if (body.kind === 'multisig' && Number.isFinite(min) && min > 0) {
		return memberCount === undefined ? `${min} signers must approve` : `${min} of its ${memberCount} signers must approve`;
	}
	return '';
}

export interface Bar {
	label: string;
	value: string;
	/** Share of the counted total, 0 to 100. */
	percent: number;
}

const num = (v: unknown) => (typeof v === 'string' || typeof v === 'number' ? Number(v) : Number.NaN);

/**
 * The result as bars: each Snapshot choice of a legacy vote, or Yes, No and
 * Abstain of a token vote. A multisig tally (approvals) has no bars.
 */
export function tallyBars(proposal: Pick<Proposal, 'tally' | 'source'>): Bar[] {
	const tally = proposal.tally ?? {};
	let rows: { label: string; raw: number; value: string }[];
	if (proposal.source === 'snapshot') {
		rows = Object.entries(tally).flatMap(([label, v]) =>
			Number.isFinite(num(v)) ? [{ label, raw: num(v), value: formatDecimal(String(v)) }] : [],
		);
	} else if (['yes', 'no', 'abstain'].some((k) => tally[k] !== undefined)) {
		rows = (['yes', 'no', 'abstain'] as const).flatMap((k) => {
			const v = tally[k];
			if (typeof v !== 'string' && typeof v !== 'number') return [];
			const value = formatToken(String(v));
			return [{ label: k.charAt(0).toUpperCase() + k.slice(1), raw: Number(value.replace(/,/g, '')), value }];
		});
	} else {
		rows = [];
	}
	const total = rows.reduce((sum, r) => sum + r.raw, 0);
	return rows.map((r) => ({ label: r.label, value: r.value, percent: total > 0 ? Math.round((r.raw / total) * 1000) / 10 : 0 }));
}

/** A multisig's approvals, `{approvals, minApprovals}`, when the tally has them. */
export function approvalsOf(proposal: Pick<Proposal, 'tally'>): { approvals: number; needed?: number } | undefined {
	const tally = proposal.tally ?? {};
	const approvals = num(tally.approvals);
	if (!Number.isFinite(approvals)) return undefined;
	const needed = num(tally.minApprovals);
	return { approvals, needed: Number.isFinite(needed) ? needed : undefined };
}

/** `8 members voted, and all of them voted For.` / `2 signers approved.` */
export function votesLine(votes: readonly VoteRow[]): string {
	const counting = votes.filter((v) => v.counts);
	if (!counting.length) return 'No votes are recorded for this proposal.';
	if (counting.every((v) => v.choice === 'Approved')) {
		return `${counting.length} ${counting.length === 1 ? 'signer' : 'signers'} approved.`;
	}
	const voters = `${counting.length} ${counting.length === 1 ? 'member voted' : 'members voted'}`;
	const choices = new Set(counting.map((v) => v.choice));
	if (choices.size === 1 && counting.length > 1) return `${voters}, and all of them voted ${counting[0].choice}.`;
	return `${voters}.`;
}

/** `Passed. Every vote was For.` for a legacy record's Result line. */
export function resultLine(status: string, votes: readonly VoteRow[]): string {
	const counting = votes.filter((v) => v.counts);
	const choices = new Set(counting.map((v) => v.choice));
	return choices.size === 1 && counting.length > 1 ? `${status}. Every vote was ${counting[0].choice}.` : `${status}.`;
}

/** The Snapshot space of a legacy vote's link, e.g. `superbenefit.eth`. */
export function snapshotSpace(link: string | undefined): string | undefined {
	return link?.match(/#\/([^/?#]+)/)?.[1];
}

/** `0x51cf…774a` */
export function shortHash(hash: string): string {
	return hash.length > 12 ? `${hash.slice(0, 6)}…${hash.slice(-4)}` : hash;
}

/**
 * Snapshot proposal text is Markdown. The server sends it as escaped
 * paragraphs that still hold their Markdown (`<p>## Summary<br>Grant…</p>`),
 * so no markup from the text can reach the reader. This renders the Markdown
 * that SuperBenefit's 16 legacy proposals use, from that escaped text:
 * headings at any line, bulleted and numbered lists (one level of nesting),
 * bold, italic, code and links. It also lifts an opening "Authors:" line out
 * for the ledger. Nothing is added, dropped or reworded.
 *
 * Links keep only http, https and ipfs addresses (ipfs through the IPFS
 * gateway). An image becomes a link to it, so nothing loads from a third
 * party. The text was HTML-escaped by the server, so a URL can't break out of
 * its attribute. HTML that isn't only paragraphs is returned as it came.
 */
export function legacyDescription(html: string): { authors?: string; html: string } {
	if (html.replace(/<p>[\s\S]*?<\/p>/g, '').trim() !== '') return { html };
	const blocks = [...html.matchAll(/<p>([\s\S]*?)<\/p>/g)].map((m) => (m[1] ?? '').split(/<br\s*\/?>/));
	let authors: string | undefined;
	const first = blocks[0];
	const byline = first?.length === 1 ? /^Authors?:\s*(.+)$/i.exec(first[0]!.trim()) : null;
	if (byline) {
		authors = inline(byline[1]!);
		blocks.shift();
	}
	return { authors, html: blocks.map(renderBlock).join('') };
}

type ListKind = 'ul' | 'ol';
interface ListItem {
	html: string;
	sub?: { kind: ListKind; items: string[] };
}

const HEADING = /^\s*(#{1,6})\s+(.+?)\s*#*\s*$/;
const BULLET = /^(\s*)[-*+]\s+(.*)$/;
const NUMBER = /^(\s*)(\d+)[.)]\s+(.*)$/;

/** One blank-line separated block, as lines of escaped text. */
function renderBlock(lines: readonly string[]): string {
	const out: string[] = [];
	let para: string[] = [];
	let list: { kind: ListKind; start: number; items: ListItem[] } | undefined;
	const flushPara = () => {
		const text = para.map((line) => line.trim()).filter((line) => line !== '');
		if (text.length) out.push(`<p>${text.map(inline).join('<br>')}</p>`);
		para = [];
	};
	const flushList = () => {
		if (!list) return;
		const start = list.kind === 'ol' && list.start !== 1 ? ` start="${list.start}"` : '';
		const items = list.items.map((item) => {
			const sub = item.sub ? `<${item.sub.kind}>${item.sub.items.map((s) => `<li>${s}</li>`).join('')}</${item.sub.kind}>` : '';
			return `<li>${item.html}${sub}</li>`;
		});
		out.push(`<${list.kind}${start}>${items.join('')}</${list.kind}>`);
		list = undefined;
	};
	for (const line of lines) {
		const heading = HEADING.exec(line);
		if (heading) {
			flushPara();
			flushList();
			// The page's own h2 is "The proposal", so its sections start at h3.
			const level = Math.min(Math.max(heading[1]!.length + 1, 3), 6);
			out.push(`<h${level}>${inline(heading[2]!)}</h${level}>`);
			continue;
		}
		const bullet = BULLET.exec(line);
		const number = bullet ? null : NUMBER.exec(line);
		if (bullet || number) {
			const indent = (bullet ? bullet[1]! : number![1]!).replace(/\t/g, '    ').length;
			const kind: ListKind = bullet ? 'ul' : 'ol';
			const text = inline(bullet ? bullet[2]! : number![3]!);
			flushPara();
			const last = list?.items[list.items.length - 1];
			if (indent >= 2 && list && last) {
				// One level of nesting: an indented item belongs to the item above it.
				if (!last.sub) last.sub = { kind, items: [] };
				last.sub.items.push(text);
				continue;
			}
			if (list && list.kind !== kind) flushList();
			if (!list) list = { kind, start: number ? Number(number[2]) : 1, items: [] };
			list.items.push({ html: text });
			continue;
		}
		if (line.trim() === '') continue;
		const last = list?.items[list.items.length - 1];
		if (list && last && /^\s{2,}/.test(line)) {
			// An indented line continues the list item above it (or its last nested item).
			const sub = last.sub?.items;
			if (sub && sub.length) sub[sub.length - 1] += ` ${inline(line.trim())}`;
			else last.html += ` ${inline(line.trim())}`;
			continue;
		}
		flushList();
		para.push(line);
	}
	flushPara();
	flushList();
	return out.join('');
}

/** A safe link target for a Markdown link or image, or undefined. */
function linkTarget(url: string): string | undefined {
	const u = url.trim();
	if (/^ipfs:\/\/[A-Za-z0-9]+$/.test(u)) return ipfsUrl(u);
	return /^https?:\/\/[^\s]+$/i.test(u) ? u : undefined;
}

/** Inline Markdown in one line of escaped text: code, images, links, bold, italic. */
function inline(text: string): string {
	const codes: string[] = [];
	// Code first, so nothing inside it is read as Markdown. ```x``` and `x` are both inline code here.
	let t = text.replace(/(`{1,3})([^`]+?)\1/g, (_m, _ticks, code: string) => {
		codes.push(`<code>${code.trim()}</code>`);
		return `\u0000${codes.length - 1}\u0000`;
	});
	t = t.replace(/!\[([^\]]*)\]\(([^)\s]+)\s*\)/g, (m, alt: string, url: string) => {
		const href = linkTarget(url);
		return href ? `<a href="${href}" rel="external noopener">${alt.trim() || 'image'}</a>` : m;
	});
	t = t.replace(/\[([^\]]+)\]\(([^)\s]+)\s*\)/g, (m, label: string, url: string) => {
		const href = linkTarget(url);
		return href ? `<a href="${href}" rel="external noopener">${label}</a>` : m;
	});
	t = t.replace(/\*\*(\S(?:[^*]*?\S)?)\*\*/g, '<strong>$1</strong>');
	t = t.replace(/(^|[\s(])__(\S(?:[^_]*?\S)?)__(?=$|[\s).,;:!?])/g, '$1<strong>$2</strong>');
	t = t.replace(/(^|[\s(])\*(\S(?:[^*]*?\S)?)\*(?=$|[\s).,;:!?])/g, '$1<em>$2</em>');
	return t.replace(/\u0000(\d+)\u0000/g, (_m, i: string) => codes[Number(i)] ?? '');
}
