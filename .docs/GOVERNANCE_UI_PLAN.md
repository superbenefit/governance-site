# Governance UI Plan (Aragon + legacy Snapshot)

Status: **proposal**, researched 2026-12-01. Companion docs:

- [research/aragon-tooling.md](research/aragon-tooling.md): what happened to Aragon's UI kit, templates and data APIs
- [research/sb-dao-onchain.md](research/sb-dao-onchain.md): the actual structure of `sb.dao.eth`, with endpoints and response samples
- Backend plan: `superbenefit/governance-server` → `docs/HONO_BACKEND_PLAN.md`

## 1. What we learned

### 1.1 Aragon's tooling, reconstructed

| Thing | 2024 state (what the old docs described) | State on 2026-12-01 |
|---|---|---|
| UI kit | `@aragon/ods`, then `@aragon/gov-ui-kit` in its own repo, React 18, Tailwind 3 preset | `@aragon/gov-ui-kit` **3.2.0** is still published and current. It needs React 19, Tailwind **4.1+** (CSS-first `@theme`, `--guk-*` vars), wagmi 3, viem 2.37+, react-query 5, react-hook-form. The standalone repo was archived 2025-09. The kit now lives in the `aragon/app` monorepo (`packages/gov-ui-kit`). Storybook: https://uikit.aragon.org. GPL-3.0. |
| App template | `aragon/app-template`, `aragon/gov-app-template` ("Aragonette") | `app-template` returns 404. `gov-app-template` has had no commits since 2025-01 and is still on Next 14, React 18, `@aragon/ods` and wagmi 2. It is a useful reference for **direct-RPC reads** but not something to fork. |
| Reference app | Aragon App (closed) | `aragon/app` is open source (GPL-3.0): Next 16, React 19.3, Tailwind 4.3, wagmi 3.7. It is the best reference for plugin-aware UI ("slots" registry). |
| Data | Subgraph + `@aragon/sdk-client` | **Both are dead for OSx ≥1.4. Our DAO is OSx 1.4.0.** The App reads a keyed backend through `app.aragon.org/api/backend/v2/...`, which is undocumented, open CORS and keyless. That backend is scheduled for retirement (ADR accepted 2026-10-06) in favour of a private Envio indexer. ABIs and addresses now come from the `aragon/artifacts-hub` git repo, because the npm artifact packages are deprecated. |

The most useful takeaways:

1. The kit is **not** stale. It already targets the modern stack (React 19 / Tailwind 4 / wagmi 3). What is stale is everything *around* it: the docs, the templates and the subgraph.
2. **The kit does not fetch data.** It renders the props you give it. We must own the data layer either way.
3. Aragon's own data layer is in flux. Do not couple the site to it. Put our governance server between us and Aragon (see backend plan).

### 1.2 What our DAO actually looks like

The `sb.dao.eth` DAO address is `0x652Bfd63FE50Ea2F6D0163a7FAF1E8f21C2870CD` (Ethereum mainnet, created at block 26329757). It has four "processes" (plugins):

| Process (slug) | Plugin | Address | Rules | Power over DAO |
|---|---|---|---|---|
| Admin (`admin`) | Admin | `0x2333…A6d2` | 2 admins, each can act alone | **Unrestricted** `EXECUTE` |
| General Circle (`gcp`) | Multisig | `0x05e7…6020` | 3 of 6 signers | **Unrestricted** `EXECUTE` |
| Operational Governance (`cell`) | Multisig | `0xEbfE…8bf7` | 2 of 2 | **Unrestricted** `EXECUTE` |
| Community Governance (`sbp`) | Token Voting (SPRB v2) | `0x59e2…Efd8` | 50% support, 10% min participation, 14-day minimum, 10,000 SPRB to propose, vote replacement | **Conditioned**: only `setMetadata` (effectively signalling) |

Other facts:

- The SPRB v2 token (`0x55f4…2268`) is an Aragon `GovernanceERC20` (ERC20Votes). It has 57 holders, all minted in one transaction with no transfers since, and every holder is self-delegated.
- There have been 5 proposals so far: 4 executed admin proposals, and `GCP-1`, which is open with 1 approval.
- The `-sbp` in `?proposals=0x59e2…-sbp` is the **plugin slug** (process key `SBP`). It is not "staged proposal". No SPP is installed.
- Proposal "numbers" like `GCP-1` are an Aragon-backend construct. On-chain, OSx 1.4 proposal ids are hashes. We will number proposals ourselves (per body, by creation order).

**Display implication:** the permission graph is itself important governance information. Today, two admin keys can override everything, and token holders can only signal. The UI should show *who can actually do what*, not just list proposals. It is also worth raising with the DAO as a governance question in its own right.

## 2. Target architecture

```
Ethereum (OSx contracts, SPRB) · Blockscout · IPFS · Snapshot (archive) · Aragon API (enrichment)
                          │
                          ▼
         governance-ledger (Worker + own D1): ingest, classify live vs settled, validate, archive
                          │  service binding (RPC)
                          ▼
         governance-server (Hono on Workers): + governance repo docs, Hats, ENS
         - normalises everything into one model: Body, Proposal, Vote, Member, Permission
         - public read-only /v1 API (+ DAOIP-2 views, MCP)
                          │  service binding (build + runtime)
                          ▼
         governance-site (Astro + Starlight on Workers)
         - static pages for structure, proposals, members, agreements and policies
         - server islands for "live" bits (active tallies)
         - later: React islands for wallet / voting
```

Principles:

- **The site's own data comes only from `governance-server`.** One upstream means one schema, one cache and one place to fix things when Aragon changes its API.
- **The one deliberate exception is the user-initiated validation tools.** They talk to Blockscout, a public RPC or the reader's own wallet **from the reader's browser**, so readers don't have to trust our servers (see "Validation tools" below).
- **Live and archived records are visibly different.** Open proposals show *Live: as of block N, provisional*. Settled proposals show *Archived: validated against Ethereum* with a receipt. The lifecycle class comes from the ledger (contract-reported), never from site-side date or threshold logic.
- **Static-first.** Closed proposals, structure and documents are prerendered. Only volatile data (open-proposal tallies, "your voting power") renders at request time or on the client.
- **Plugin-aware rendering.** We copy the *idea* behind `aragon/app`'s slot registry, at a much smaller scale. Each body `kind` (`admin`, `multisig`, `tokenVoting`, `snapshot`, later `spp`) maps to a small set of components (list item, voting breakdown, settings summary, status function).

## 3. UI component strategy

### Decision: don't adopt gov-ui-kit for the read-only phase; reuse its design vocabulary

Why not use the kit for phase 1:

- It ships as one ~528 KB ESM bundle with no `sideEffects` flag. Importing a single `ProposalDataListItem` pulls in wagmi, viem and Radix. For pages that are 95% static, that is a large and unnecessary hydration cost.
- It requires React islands, and **each Astro island is a separate React root**. Providers (`GukModulesProvider`, wagmi, react-query) would be duplicated per island unless we architect around it.
- It needs Tailwind v4 and imports its own `tailwindcss` layer and tokens. Starlight is not Tailwind-based, so we would be bolting a second design system onto the site.
- It is licensed **GPL-3.0**. The governance-site repo currently has no LICENSE file. Bundling GPL code into the shipped JS is fine for a public repo, but we should consciously pick a compatible license first.

What we take from it:

- **Information architecture.** The fields shown per proposal list item and the `ProposalStatus` vocabulary (`PENDING`, `ACTIVE`, `ACCEPTED`, `REJECTED`, `EXECUTED`, `EXPIRED`, `EXECUTABLE`, `VETOED`, `ADVANCEABLE`), plus how token and multisig breakdowns are drawn (support bar with a threshold marker, participation vs. min-participation marker, and "x of n approvals").
- **Status semantics.** These are per plugin, and we compute them on the **server** (see the backend plan), not in the UI.
- Visual reference for the design: https://uikit.aragon.org.

Build instead: zero-JS **Astro components** using Starlight/design tokens (`src/styles/design-tokens.css`):

```
src/components/governance/
  BodyCard.astro              # name, kind, rules summary, member count, power badge
  PermissionGraph.astro       # who → can do what on the DAO (table + optional SVG/Mermaid diagram)
  ProposalListItem.astro      # title, body tag, status pill, dates, result summary
  ProposalStatus.astro        # status pill (shared vocabulary)
  ProposalActions.astro       # decoded actions (from server) with raw-calldata fallback
  breakdown/
    TokenVotingBreakdown.astro   # yes/no/abstain bars, support threshold & min-participation markers
    MultisigBreakdown.astro      # x of n approvals, signer list with ✓
    AdminBreakdown.astro         # executed by …
    SnapshotBreakdown.astro      # choices + scores (legacy)
  MemberRow.astro             # address/ENS/avatar, bodies they sit in, voting power, roles (Hats)
  Address.astro               # ENS-or-short-address + Etherscan link + copy button (tiny inline script)
  registry.ts                 # kind → components map (the "slots" idea)
```

### Phase 3 (interactive): adopt gov-ui-kit *where interactivity lives*

When we add voting and proposal creation, the kit becomes worth its weight because wallet flows are where it adds real value. The pattern:

- Use **one React island per interactive surface**, mounted `client:only="react"` (for example the voting panel on a proposal page, or a "create proposal" page). Each island renders a single `<GovernanceProviders>` (wagmi + react-query + `GukModulesProvider`) at its root. Don't spread kit components across many small islands.
- Share wallet state across islands with nanostores (`@nanostores/react`), which works across separate React roots, and let wagmi's own storage persist the connection.
- Scope the kit's CSS to the interactive pages (import `@aragon/gov-ui-kit/build.css` only inside the island entry, or use Tailwind v4 `@source` limited to the kit), and verify it doesn't restyle Starlight's chrome.
- Writes go wallet → chain directly (viem/wagmi). Reads still come from governance-server, which should index the result within a block or two (see the backend plan's "fast refresh" hook).
- If the bundle cost or GPL becomes a problem, the fallback is our own components plus a small wallet library (Reown AppKit / ConnectKit). The data contracts are unchanged.

## 4. Site changes, phased

### Phase 0: rebuild the site foundation (prerequisite)

The current site was never finished, so we **rebuild it on a fresh foundation** rather than upgrading it in place.

**Keep:**

- the `src/content/governance` submodule
- the Worker name, custom domains and `wrangler.jsonc` routes
- the design tokens, if still wanted: `src/styles/design-tokens.css` is a reviewable starting point, not a constraint

**Drop:**

- `snapshot-loader.ts` and its file cache (the server owns Snapshot now)
- the 462-line custom `Sidebar.astro` and the `PageFrame.astro` override
- the index pages that regex-parse frontmatter by hand
- `debug-collections.astro`, `nav-test.astro`
- `graphql-request`

**Steps:**

1. Scaffold **Astro 7 + Starlight 0.43** with **`@astrojs/cloudflare`** (v14). Pages are prerendered by default; only server islands and live collections render on demand.
2. **Content.** Load the governance submodule through build-time collections with a real schema, and render index pages from `index.md` through the content API (no hand parsing). Evaluate whether Starlight's own `docs` collection, with a custom loader pointed at the submodule, can drive autogenerated sidebars. That would replace the custom sidebar entirely. If not, build a small sidebar generator from collection entries.
3. Add a **service binding** `GOVERNANCE_API → governance-server` in `wrangler.jsonc`. At runtime, call it through the binding (no public hop, no CORS, no rate-limit contention). At build time (CI), call the public `https://governance-server.superbenefit.dev/v1` URL **once per collection per build**.
4. Add a `LICENSE` (needed before any GPL dependency lands in phase 3).
5. **CI:** `astro check`, build, and a link checker. Deploy only from `main`.

### Phase 1: read-only governance display (first priority)

Data plumbing:

- Add `src/lib/governance-api.ts`, a tiny typed client: `fetch` with a timeout, base URL from env, and Zod schemas **imported from the server package** (or a shared `@superbenefit/governance-schema` workspace package) so both sides agree on shapes.
- Replace `snapshot-loader.ts` (which currently talks to Snapshot directly) with build-time loaders backed by the server:
  - `bodies` → `GET /v1/bodies`
  - `proposals` → `GET /v1/proposals` (unified Aragon + Snapshot, with `source` and `body` fields)
  - `members` → `GET /v1/members`
  - `permissions` → `GET /v1/permissions`
- For volatile data, add `src/live.config.ts` with a live collection (`activeProposals`) whose loader returns Astro 7 **cache hints**. It is used only by server islands.

Pages / routes:

| Route | Content | Rendering |
|---|---|---|
| `/governance` (extend existing) | DAO identity, bodies overview, **"Who can do what"** permission summary, links to agreements and policies that govern each body | static |
| `/governance/bodies/[slug]` | body rules (thresholds, durations, signers/holders), its proposals, its members | static |
| `/proposals` | unified list with filters (body, source, status, year); Snapshot history labelled "Legacy (Snapshot)" | static + small client-side filter script |
| `/proposals/[slug]` | e.g. `/proposals/gcp-1`, `/proposals/snapshot-16`: description (sanitised HTML from server), timeline, breakdown, decoded actions, votes, **receipt panel**, links to Aragon/Snapshot | Settled: fully static. Live: static shell + `server:defer` live island |
| `/governance/ledger` | ledger status: coverage through block N, last weekly completeness check, pending validations, discrepancy log; plus a "validate everything" tool | static + validation island |
| `/members` | everyone with any governance role: token holders, signers, admins, Hats wearers; filterable by body | static |
| `/members/[address]` | per-member profile: memberships, voting power, votes cast (Aragon + Snapshot), roles | static |
| `/token` (optional) | SPRB supply and distribution | static |

Sidebar: add a "Governance" group (Structure, Bodies, Members) next to the existing Agreements / Policies / Proposals groups in `Sidebar.astro`.

Freshness:

- The server fires a **deploy hook** only when the dataset's content hash changes (debounced to 10 min), never on a timer. This could be a GitHub `repository_dispatch` on `governance-site`, or a Workers Builds deploy hook. The site then rebuilds, so static pages are at most a few minutes stale.
- Open-proposal tallies are rendered by a server island with `Cache-Control: max-age=60, stale-while-revalidate=300`.

### Validation tools (phase 1: receipts and links; phase 2: in-browser validation)

**Receipt panel (phase 1, zero JS).** On every ledger-backed record (proposal, vote, membership, permission):

- chain, contract address, event name, block number and hash, tx hash, log index, and the decoded event arguments
- the archive `record_hash` (settled) or `observed_block` (live)
- the IPFS CID of the metadata
- **Inspect links:**
  - Blockscout: tx, block, contract, the contract's logs tab
  - Etherscan: tx `#eventlog`, address, block
  - IPFS: CID link
- "Download receipt" (JSON) for offline checking

**In-browser validator (phase 2).** A small island loaded on click, using viem only (no wagmi, no gov-ui-kit). It never runs automatically, so it costs nothing unless a reader asks.

- **Source picker:**
  1. Blockscout API (keyless, CORS-enabled; the default)
  2. the reader's wallet provider (EIP-1193, read-only calls, no connection prompt beyond what the wallet requires)
  3. a custom RPC URL
- **Archived record:**
  - fetch the tx receipt, find the log by index, and decode it with bundled ABIs
  - compare every displayed field, showing ✓/✗ per field
  - recompute `record_hash` from the downloaded record using the shared canonical-JSON library
  - read the final flags with `eth_call` at the settlement block (needs an archive-capable source; the picker says when a source can't do this)
- **Live record:** `eth_call getProposal` / `canExecute` at `latest`, shown against the displayed numbers with the block they were observed at.
- **Completeness:** list all `ProposalCreated` logs for a body's plugin address through Blockscout, then compare with our list: "Blockscout: 7 · this site: 7 ✓".
- **IPFS:** fetch the raw block, `crypto.subtle.digest('SHA-256')`, and compare with the CID multihash.
- Results stay in the browser. Nothing is reported back to us.

**Shared code:** canonical JSON, `record_hash`, ABIs and decoders live in one package (`@superbenefit/governance-ledger-schema`) used by both the ledger Worker and the site validator. Both sides then compute identical hashes.

### Phase 2: richer structure and cross-linking

- **Policies ↔ bodies.** Add frontmatter to governance documents (for example `governs: [gcp]`, `enactedBy: GCP-3`) so policy pages show which body they govern and which proposal enacted them. The server's D1 schema already has `enacted_by` and relationship tables.
- **Hats roles** on member pages, and in the structure diagram as a tree.
- **Activity feed** (`/activity`) across Aragon and Snapshot.
- **Structure diagram.** Generate a Mermaid or SVG view of DAO → plugins → permissions → conditions, with Hats subtrees beneath.

### Phase 3: interactive (planning only)

- **Wallet connect.** Use `client:only` React + wagmi 3 + a connector UI (Reown AppKit or ConnectKit). Show the connected wallet's voting power and memberships, using `GET /v1/members/:address` from the server.
- **Vote and approve.** Token Voting `vote(proposalId, option, tryEarlyExecution)`, Multisig `approve(proposalId, tryExecution)`, and `execute(proposalId)` when executable. Use gov-ui-kit's `ProposalVoting*` components.
- **Create proposal.** Pin metadata to IPFS, then call `createProposal`. Pinning must go through the server (`POST /v1/ipfs/pin`, members tier) so no Pinata key reaches the browser. The action builder could start with templates for common actions (transfer, setMetadata, permission changes).
- **Sign-in.** Use SIWE through the existing **`sb-auth`** Better Auth service (`auth.superbenefit.org`) for off-chain features such as drafts, comments and notifications. The server verifies sessions or JWTs (see the backend plan's auth tiers). On-chain actions never need the session; the wallet signature is the authority.
- **Delegation UI** (ERC20Votes `delegate`), if the DAO starts using delegation.
- **SPP.** If the DAO adopts staged proposals, add a `spp` kind with gov-ui-kit's `ProposalVotingStage*` components.

## 5. Open questions for the DAO / maintainers

1. **Bodies and docs.** Confirm the mapping between Aragon processes and the governance docs (for example, does `gcp` = the General Circle in `policies/metagovernance/general-circle-policy.md`?).
2. **Proposal URLs.** Should they use Aragon's numbering (`GCP-1`), or should we mint our own stable slugs? Aragon's numbering comes from their backend, so we will reproduce it ourselves (per-body creation order). It should match, but we should verify against the App.
3. **Snapshot history.** Is Snapshot history display-only (archived), or will Snapshot still be used for signalling alongside `sbp`?
4. **License.** Which license should governance-site take? This gates GPL-3.0 gov-ui-kit adoption in phase 3.
5. **Admin keys.** The admin plugin's two keys and the unrestricted multisigs are probably bootstrap scaffolding. Do we want the UI to flag them explicitly as "bootstrap / temporary powers"?
