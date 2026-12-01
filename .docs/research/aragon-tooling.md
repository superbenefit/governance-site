# Aragon governance UI tooling: what existed and what is current (as of 2026-12-01)

Legend: **[V]** = verified directly (npm registry, package tarball, cloned source, live HTTP call). **[I]** = inferred / not directly confirmed.

Method notes: `gh api` was blocked for aragon/* in this session, but `git clone --depth 1` of public repos worked, as did the npm registry, raw.githubusercontent.com, docs.aragon.org and app.aragon.org. web.archive.org (WebFetch and CDX API) was unreachable from this environment, so old devs.aragon.org pages were **not** recovered from Wayback; the old setup docs were reconstructed from package tarballs and repo history instead.

---

## 0. TL;DR

- **`@aragon/gov-ui-kit` is alive.** Latest is **3.2.0, published 2026-12-01** [V]. The standalone repo `aragon/gov-ui-kit` was **archived on 2026-09-25** [V]. The kit now lives in the **`aragon/app` monorepo at `packages/gov-ui-kit`** (since 3.0.0, 2026-11-10) [V]. License **GPL-3.0** [V]. It requires **React 19, Tailwind v4.1+, wagmi 3, viem 2.37+, @tanstack/react-query 5.90+** [V].
- **`@aragon/ods` is deprecated** on npm: "Please use @aragon/gov-ui-kit instead". Its last release was 1.0.24 (latest tag), 2024-04 [V].
- **Templates:** `aragon/app-template` returns 404, so it is private or deleted [V]. `aragon/gov-app-template` ("Aragonette") is not archived but has been dormant since **2025-01-07**. It is still on `@aragon/ods` 1.0.44, Next 14, React 18 and wagmi 2, and reads from chain directly through viem [V]. `aragon/app` (Next 16, React 19) is the active reference app [V].
- **Data access:** The **OSx subgraph and `@aragon/sdk-client` are dead for OSx 1.4+ DAOs.** SuperBenefit's DAO is OSx **1.4.0** [V]. Aragon's own app reads from the **Aragon backend REST API** (`https://backend.aragonservices.in`, which needs an API key) through its public Next.js proxy `https://app.aragon.org/api/backend/...` [V]. Aragon is migrating that backend to an **Envio indexer + `@aragon/aragon-domain`** [V]. For an independent site, the stable option is **direct on-chain reads with viem plus ABIs from `aragon/artifacts-hub`**. The proxy is a convenient but unsupported shortcut [I].
- **`-sbp` suffix:** In `?proposals=0x…-sbp`, the part after the hyphen is the plugin's **`slug`**. The app builds the tab id as `${plugin.address}-${plugin.slug}`. For SuperBenefit, `0x59e266D8…Efd8-sbp` is the **Token Voting plugin "Community Governance" (processKey `SBP`)**. It has nothing to do with SPP [V].

---

## 1. `@aragon/gov-ui-kit`

### Status [V]
| Item | Value | Source |
|---|---|---|
| Latest npm | **3.2.0**, 2026-12-01 (3.0.0 2026-11-10; 2.0.0 2026-03-24; 1.7.0 2025-06-02; 1.0.0 line in 2024) | https://registry.npmjs.org/@aragon/gov-ui-kit |
| Repo field (3.x) | `github.com/aragon/app`, directory `packages/gov-ui-kit` | npm metadata |
| Old repo | `aragon/gov-ui-kit`: "This repository was archived by the owner on Sep 25, 2026". README says deprecated in favour of the monorepo | https://github.com/aragon/gov-ui-kit |
| License | GPL-3.0 (copyleft: shipping it in a public site's bundle is fine, but derivative work must be GPL-compatible) | package.json / LICENSE |
| Storybook | **https://uikit.aragon.org** (HTTP 200). The old `aragon.github.io/gov-ui-kit` link in the README now 404s | old repo README |
| Figma | https://www.figma.com/community/file/1228026689149097807 | README |
| Maturity | The README still says "pre-alpha stage; breaking changes may occur". There were 3 majors in 20 months | README |

Predecessor: **`@aragon/ods`** (Aragon ODS) is deprecated on npm with "Please use @aragon/gov-ui-kit instead" [V].

### Peer dependency history [V] (from npm metadata)
| Version range | React | Tailwind | wagmi | viem | react-query |
|---|---|---|---|---|---|
| 1.0.50–1.0.55 (Oct–Nov 2024) | ^18.2 | ^3.4 | ^2.12 | ^2.21 | ^5.59 |
| 1.0.56–1.6.0 | ^18.2 \|\| ^19 | ^3.4 | ^2.13–2.15 | | |
| **1.7.0 (2025-06-02)**: "Migrate library to Tailwind CSS v4" | ^18.2 \|\| ^19 | **^4.1** | ^2.15 | | |
| 1.28–1.29.x (Feb–Mar 2026) | ^18 \|\| ^19 | ^4.1 | ^2.19 \|\| ^3 | | |
| **2.0.0 (2026-03-24)**: "Require React 19 and wagmi v3" | **^19** | ^4.1 | **^3.0** | ^2.37 | ^5.90 |
| 3.x (current) | ^19 | ^4.1 | ^3.0 | ^2.37 | ^5.90 |

3.2.0 also has these peers: `react-dom ^19`, `react-hook-form ^7.63`, and `@tailwindcss/typography ^0.5` (Tailwind and typography are optional peers for the Tailwind path).

3.2.0 runtime deps [V]: about 14 `@radix-ui/react-*` primitives (accordion, alert-dialog, avatar, checkbox, dialog, dropdown-menu, focus-scope, progress, radio-group, switch, tabs, toggle-group, tooltip, visually-hidden). It also uses Tiptap v3 (rich-text editor), framer-motion, luxon, sanitize-html, imask/react-imask, react-dropzone, @floating-ui/dom, blockies-ts and classnames.

### What it contains [V] (from `dist/types/src` in the 3.2.0 tarball)
**Core** (`core/components`): accordion, addressOutput, alerts, avatars, breadcrumbs, button, cards, clipboard, collapsible, dataList (with pagination/filter/skeleton patterns), definitionList, dialogs, documentParser, dropdown, forms (inputs, text editor, etc.), `GukCoreProvider`, heading, icon (`IconType`), illustrations, link, progress, spinner, states (empty/error), tabs, tag, toggles, tooltip.

**Modules** (`modules/components`, the web3/governance-aware parts):
- `proposal/`
  - **ProposalDataListItem** (Structure, Skeleton, Status)
  - **ProposalVoting**, with Container, Stage, StageContainer (multi-stage/SPP-aware), Tabs, Status, Progress, Details, Votes, BodySummary/BodySummaryList(Item) and BodyContent (multi-body), **BreakdownToken**, **BreakdownMultisig**
  - **ProposalActions** (Root, Container, Item, Footer, Context, **ProposalActionsDecoder**)
  - `proposalUtils`, including the `ProposalStatus` enum: ACCEPTED, ACTIVE, ADVANCEABLE, DRAFT, EXECUTED, EXPIRED, FAILED, PENDING, EXECUTABLE, REJECTED, VETOED, UNREACHED
- `member/`: MemberAvatar, **MemberDataListItem**
- `dao/`: DaoAvatar, **DaoDataListItem**
- `vote/`: VoteDataListItem, VoteProposalDataListItem (veto variant)
- `asset/`: AssetDataListItem, AssetTransfer
- `transaction/`: TransactionDataListItem, TransactionDetail, TransactionDetailSummary
- `smartContract/`: SmartContractFunctionDataListItem
- `action/`: ActionSimulation
- **AddressInput** (ENS resolution through wagmi)
- **Wallet** (connect button showing the address or ENS)
- **GukModulesProvider**

3.0.0 breaking change [V]: all *built-in* proposal-action views were removed (ProposalActionChangeMembers, ChangeSettings, TokenMint, UpdateMetadata, WithdrawToken). `ProposalActions.Item` now renders a basic view only through a `CustomComponent`. Otherwise it shows the decoded or raw view (ProposalActionsDecoder).

### Styling [V]
- Tailwind v4 CSS-first. `index.css` imports `src/index.css` (core component CSS plus `theme/`) and then `@import "tailwindcss" source("./src")`.
- Theme tokens are CSS custom properties prefixed **`--guk-`**: primitives, semantic, colorRoles, spacing/spacingRoles, typography/typeRoles (`--guk-type-*`), focusRing and gradients. They are declared in `@theme` blocks with custom `@utility` definitions. In v1 (Tailwind 3) the same tokens were wired through a `tailwind.config.js` that mapped `primary-50…900` and `neutral-0…900` to `var(--guk-color-…)`.
- `build.css` (about 240 KB) is a precompiled stylesheet for the "standalone" path (built with Tailwind 4.3.5).

### Intended setup (current docs: `packages/gov-ui-kit/docs/installation.mdx`, mirrored at uikit.aragon.org) [V]
1. `npm i @aragon/gov-ui-kit`, plus `@tailwindcss/typography` if you use Tailwind.
2. **Tailwind path:** in your main CSS file:
   ```css
   @import 'tailwindcss';
   @import '../node_modules/@aragon/gov-ui-kit/index.css';
   @source '../node_modules/@aragon/gov-ui-kit';
   ```
   **Standalone path:** `import '@aragon/gov-ui-kit/build.css'`.
3. Wrap the app in `GukModulesProvider`. It accepts `wagmiConfig` (default: open RPCs for ethereum, base, polygon and arbitrum plus testnets), `wagmiInitialState`, `queryClient`, `coreProviderValues` (a custom `Link` and `Img` component, for example Next's `Link`) and `copy` (i18n strings). Core-only usage needs just `GukCoreProvider`.

### Friction for Tailwind v4 / React 19 / Astro islands
- **Tailwind v4 and React 19:** both are supported natively since 1.7.0 and 2.0.0 [V]. React 18 is no longer supported (use ≤1.29.x for that).
- **The CSS takes over your Tailwind theme [I].** `index.css` defines `@theme` tokens and its own `@import "tailwindcss"`. Importing it into an existing Starlight/Tailwind setup may override fonts, colours and spacing, and Preflight may clash with Starlight's styles. Two safer options: use `build.css` scoped to the islands, or import only the tokens and component CSS and test the cascade.
- **Single barrel ESM bundle [V].** `dist/index.es.js` (about 528 KB) imports wagmi, viem, react-query, Tiptap, framer-motion and every Radix primitive at the top level, and `package.json` declares no `sideEffects` field. Tree-shaking is therefore likely to be weak [I], and importing even `Button` pulls wagmi/viem into the island graph.
- **Providers per island [I].** Every Astro island is a separate React root, so React context (wagmi, react-query, GukModules) is **not shared across islands**. Either put all interactive governance UI in one island, or create the wagmi config and QueryClient as module singletons and wrap each island in its own provider using them.
- **SSR [I].** The bundle has no `"use client"` directives [V]. wagmi needs browser APIs for connectors, so `client:only="react"` is the safest directive for wallet and AddressInput islands. Purely presentational modules (ProposalDataListItem.Structure, MemberDataListItem.Structure) may SSR fine inside a provider.
- **Churn and license:** the kit is pre-alpha, had 3 majors in 20 months and is GPL-3.0. Pin an exact version.

---

## 2. Templates

| Repo | Status | Stack | Data access |
|---|---|---|---|
| `aragon/app-template` | **404**: private or deleted [V] | n/a | n/a |
| `aragon/gov-app-template` ("Aragonette": the issue template says "improve Aragonette" and the deploy script names "Aragonette DAO") | **Not archived, but dormant.** Last commit 2025-01-07, 9 stars, license **AGPL-3.0**, description "An Aragon OSx simplified UI template for your custom DAO" [V] | Next 14.1 (pages router), React 18.2, `@aragon/ods` 1.0.44 (deprecated), wagmi 2.12, viem 2.19, @web3modal/wagmi, react-query 5 with persist-client, Bun [V] | **Direct RPC only** [V]. Plugin hooks use viem `getLogs`/`getContractEvents` plus `readContract` (for example `plugins/multisig/hooks/useProposalCreatedLogs.ts` and `useProposal.ts`). There is no subgraph and no SDK. Addresses come from env vars `NEXT_PUBLIC_DAO_ADDRESS`, `NEXT_PUBLIC_*_PLUGIN_ADDRESS` and `NEXT_PUBLIC_TOKEN_ADDRESS`. Metadata is fetched from IPFS |
| `aragon/app` (open-source Aragon App) | **Active.** Last commit 2026-12-01. pnpm + Turborepo monorepo: `apps/app` (`@aragon/app` 1.47.0, GPL-3.0), `apps/assistant`, `apps/docs`, `packages/gov-ui-kit`, `packages/aragon-domain` [V] | Next **16.4**, React **19.3**, Tailwind **4.3**, wagmi **3.7**, viem **2.57**, react-query **5.107**, Reown AppKit [V] | **Aragon backend REST** (server-side with an API key; browser calls go through the `/api/backend` proxy route). RPC for writes and current-state reads (Alchemy/Ankr/dRPC keys), Pinata for IPFS, Safe Transaction Service, and Envio (in migration) [V] |

**Plugin coverage:**
- gov-app-template `plugins/` [V]: `multisig`, `tokenVoting`, `lockToVote`, `opt-multisig`, `optimistic-proposals` (dual governance / optimistic veto), `emergency-multisig` (encrypted proposals: libsodium, with a public-key registry), `members` (delegation wall).
- aragon/app `src/plugins/` [V]: `adminPlugin`, `multisigPlugin`, `tokenPlugin`, **`sppPlugin`**, `lockToVotePlugin`, `safeMultisigPlugin`, `gaugeVoterPlugin`, `capitalDistributorPlugin`, `crossChainControllerPlugin`.

**Architecture patterns worth copying** [V]:
1. **A plugin registry with "slots"** (`apps/app/docs/slots/overview.md`). Modules declare slot IDs (`GovernanceSlotId`, `SettingsSlotId`, …). Each plugin registers components or functions for those slots (for example "proposal list item", "voting breakdown" or "member list"), and pages render `<PluginSingleComponent slotId pluginId>`. This is how one proposal page handles token voting, multisig and SPP. gov-app-template does a simpler version: a `plugins/index.ts` array of `{id, folderName, title, pluginAddress}` with one folder per plugin.
2. **Plugin identity is `address + slug`.** The proposal URL slug is `${plugin.slug}-${incrementalId}`, uppercased (for example `/dao/ethereum-mainnet/sb.dao.eth/proposals/GCP-1`). The list filter param is `?proposals=<address>-<slug>`.
3. **A server-side proxy** keeps API keys off the client: `/api/backend/*` goes to `ARAGON_BACKEND_URL`.
4. **Normalized IDs:** DAO id `{network}-{address}` (for example `ethereum-mainnet-0x652B…70CD`). Proposal id `{creationTxHash}-{pluginAddress}-{proposalIndex}`.

---

## 3. Data access for OSx DAOs (late 2026)

### Facts about SuperBenefit's DAO [V] (live call, 2026-12-01)
`GET https://app.aragon.org/api/backend/v2/daos/ethereum-mainnet/ens/sb.dao.eth` returns:
- `id`: `ethereum-mainnet-0x652Bfd63FE50Ea2F6D0163a7FAF1E8f21C2870CD`, `version`: **"1.4.0"**, created 2026-11-02 (block 26329757).
- Metrics: 5 proposals, 61 members.
- Plugins:

| Address | Type | Build | slug / processKey | Name |
|---|---|---|---|---|
| `0x2333d0fF…A6d2` | admin | r1 b2 | `admin` | (none) |
| `0x05e781bD…6020` | multisig | r1 b3 | `gcp` / GCP | "General Circle" |
| `0xEbfE2411…8bf7` | multisig | r1 b3 | `cell` / CELL | "Operational Governance" |
| `0x59e266D8…Efd8` | tokenVoting | r1 b5 | **`sbp` / SBP** | "Community Governance" (token `0x55f4a38d…2268`) |

No SPP plugin is installed.

### Option A: Aragon backend REST API [V for endpoints, I for stability]
- **Base URL:** `ARAGON_BACKEND_URL=https://backend.aragonservices.in` (from `apps/app/config/.env.production`). Direct unauthenticated calls return **403**; the backend needs `NEXT_SECRET_ARAGON_BACKEND_API_KEY`. Production uses `NEXT_PUBLIC_API_VERSION=v3` for some routes.
- **Public proxy:** `https://app.aragon.org/api/backend/<path>` works without a key for GETs and returns `access-control-allow-origin: *` [V]. It is an internal BFF route, not a documented public API [I].
- **Endpoints found in source** (`src/shared/api/*Service`, `src/modules/governance/api/governanceService`):
  - DAOs: `/v2|v3/daos/:id`, `/v2/daos/:network/ens/:ens`, `/v2/daos/member/:address`, `/v2/permissions/:network/:daoAddress`, `/v2/policies/:network/:daoAddress`
  - Members: `/v2/members?daoId&pluginAddress&page&pageSize`, `/v2/members/:address?daoId&pluginAddress&tokenAddress`, `/v2/members/:memberAddress/:pluginAddress/exists`
  - Proposals: `/v2/proposals?daoId&pluginAddress&creatorAddress&isSubProposal&isExecuted&onlyActive&includeLinkedAccounts&page&pageSize&sort`, `/v2/proposals/slug/:slug?daoId` (for example `GCP-1`), `/v2/proposals/:id/actions`, `/v2/proposals/can-create-proposal`, `/v2/votes`
  - Plugins: `/v2/plugins/by-dao/:network/:address/details`, `/v2/plugins/installation-data`
  - Other: `/v2/tokens/:network/:address`, `/v2/assets`, `/v2/transactions`, `/v2/contract/:network/:address(/decode)`, `/v3/contract/:network/decode-batch`, `/v2/simulations/...`, `/v2/safe/...`, `/v2/gauge/...`
  - Responses are paginated as `{metadata:{page,pageSize,totalPages,totalRecords}, data:[…]}`.
- **Verified live for SB:** proposals (5 returned), proposal by slug `GCP-1` (includes title, description HTML, `startDate`/`endDate`, `metadataUri`, `executed`), members of the token-voting plugin (57, with `votingPower` and metrics), and policies (`[]`).
- **Caveat:** `status` is `null` in list responses. The app derives proposal status client-side per plugin [V/I].
- **Being replaced [V]:** ADR `apps/app/docs/projectDocs/dataLayerMigration.md` (accepted 2026-10-06) says the goal is that "every read the app makes moves off `app-backend`, and `app-backend` is retired". Reads move to **`aragon/aragon-indexer` (Envio HyperIndex, GraphQL)** behind **`@aragon/aragon-domain`** (npm 0.4.2, 2026-11-17, GPL-3.0). The ADR promises route paths and JSON shapes stay the same during the cutover, so the proxy URLs should keep working for a while [I]. `aragon-indexer` is not publicly cloneable [V], and the Envio endpoint needs `ENVIO_API_TOKEN`. So `aragon-domain` is not usable without Aragon's credentials [I]. Today it covers only TokenVoting membership and ENS text records [V].

### Option B: OSx subgraph (The Graph) [V: deprecated]
Aragon's blog post "Upcoming Changes in the Aragon App" (2025-05-23) says the SDK and subgraphs are supported only for OSx ≤1.3, and "We do not plan to upgrade the SDK or subgraphs to support version 1.4 or later". The legacy app was retired 2025-06-30. The `aragon/osx` repo no longer contains `packages/subgraph`, and `docs.aragon.org/osx/subgraph` returns 404. **SuperBenefit is OSx 1.4.0, so the subgraph is not an option.** Old subgraph IDs could not be recovered because Wayback was unreachable.

### Option C: `@aragon/sdk-client` [V: deprecated]
npm 1.26.0 (2024-07-24) is marked "Package no longer supported". It depended on the subgraph. Do not use it.

### Option D: direct on-chain reads (viem) [V for packages; recommended]
- **ABIs and addresses:** the per-plugin `@aragon/*-plugin-artifacts` packages and `@aragon/osx-artifacts` (1.4.7) are all **deprecated on npm**: "Please refer to https://github.com/aragon/artifacts-hub". **`aragon/artifacts-hub`** is the canonical source. It is used as a git submodule, not an npm package. It has `addresses/<chainId>.json` (osx core, management DAO, ENS, `plugins.{admin,multisig,token-voting,spp,lock-to-vote,crosschain}` with versioned setup and implementation addresses) and `abi/<component>/<Contract>.json`, plus viem `as const` bindings (`MultisigABI`, `TokenVotingABI`, versioned under `v1.3/` and so on). `@aragon/osx-commons-configs` (1.4.6, 2025-06-06) still exists but is older.
- **Reading pattern** (what gov-app-template does):
  - `proposalCount()` / `getProposal(id)` / `canVote` / `hasApproved` / `getVote` on the plugin.
  - `getLogs` for `ProposalCreated`, `VoteCast`/`Approved` and `ProposalExecuted`.
  - Fetch metadata from IPFS (`metadataUri`).
  - `isMember` on the multisig; `getVotes` / `delegates` on the ERC20Votes token.
  - Admin proposals are ProposalCreated/Executed events on the Admin plugin.
- Caveat: OSx 1.4 proposal IDs are large uint256 hashes, not sequential (for example `1800592…1122`). The app's `incrementalId` (GCP-1) is a backend/indexer construct, so you need to number proposals by creation order yourself [V/I].
- **Recommendation [I]:**
  - **Static Astro build:** read on-chain with viem at build time, using artifacts-hub ABIs and the plugin addresses above (event logs from DAO creation block 26329757). Optionally enrich from the `app.aragon.org/api/backend` proxy, treating it as best-effort.
  - **Islands:** use wagmi for wallet and vote actions.
  - This is the only path that is both stable and needs no credentials. The backend proxy is the fastest way to get parity with the Aragon App, but it is undocumented and mid-migration.

---

## 4. SPP (Staged Proposal Processor) and the `-sbp` suffix

- **The `-sbp` suffix [V]:** `?proposals=<addr>-<slug>` comes from `daoUtils.getPluginTabId()`: `` `${plugin.address}-${plugin.slug}` ``. Safe accounts append `-${daoAddress}`. The **slug is the plugin's lower-cased process key**, set when the "process" is configured in the app. For SB, `0x59e266D8d2715773ec640Dd7B1EDaC507929Efd8-sbp` selects the **Token Voting "Community Governance" plugin**. The other tabs are `…6020-gcp`, `…8bf7-cell` and `…A6d2-admin`. Proposal pages use `/proposals/SBP-<n>` and `GCP-<n>`. **"sbp" is not an abbreviation of "staged/SPP"**; it is SuperBenefit's own process key [V for SB data; "SuperBenefit Proposal" is an inferred meaning].
- **SPP itself** (`https://docs.aragon.org/plugins/spp-plugin`, with subpages for stages-and-bodies, lifecycle and composing-bodies) [V]:
  - SPP is a meta-governance plugin that routes a proposal through an ordered list of **stages**. Each stage has **bodies** (plugins or addresses), approval and veto thresholds, and a time window. Stage shapes are approval, optimistic and timelock.
  - Bodies report automatically (sub-plugins create sub-proposals) or manually.
  - Proposals become ADVANCEABLE once thresholds are met, and anyone may advance or execute by default.
  - Creation is gated by `SPPRuleCondition`.
  - SPP implements `IProposal`, so SPPs can be nested.
  - Permissions: `CREATE_PROPOSAL`, `ADVANCE`, `EXECUTE_PROPOSAL`, `UPDATE_STAGES`.
- **SPP in the tooling:** the backend exposes `isSubProposal` and `isSubPlugin` flags, and the app has `sppPlugin`. gov-ui-kit has `ProposalVotingStage`, `ProposalVotingStageContainer` and `BodySummary*` for multi-stage display, plus the ADVANCEABLE/UNREACHED statuses [V]. artifacts-hub lists `spp` addresses and ABIs [V]. SuperBenefit currently has **no SPP installed** [V].

---

## Key sources
- npm: https://registry.npmjs.org/@aragon/gov-ui-kit, https://registry.npmjs.org/@aragon/ods, https://registry.npmjs.org/@aragon/sdk-client, https://registry.npmjs.org/@aragon/aragon-domain, https://registry.npmjs.org/@aragon/osx-artifacts
- Repos: https://github.com/aragon/app (`packages/gov-ui-kit`, `packages/aragon-domain`, `apps/app/config/.env.production`, `apps/app/docs/slots/overview.md`, `apps/app/docs/projectDocs/dataLayerMigration.md`, `apps/app/src/shared/utils/daoUtils/daoUtils.ts`, `apps/app/src/modules/governance/utils/proposalUtils/proposalUtils.ts`), https://github.com/aragon/gov-ui-kit (archived), https://github.com/aragon/gov-app-template, https://github.com/aragon/artifacts-hub
- Docs: https://uikit.aragon.org, https://docs.aragon.org (devs.aragon.org now 301s here), https://docs.aragon.org/plugins/spp-plugin, https://docs.aragon.org/repositories
- Blog: https://blog.aragon.org/upcoming-changes-in-the-aragon-app/
- Live API: https://app.aragon.org/api/backend/v2/daos/ethereum-mainnet/ens/sb.dao.eth, `/v2/proposals?daoId=ethereum-mainnet-0x652Bfd63FE50Ea2F6D0163a7FAF1E8f21C2870CD`, `/v2/proposals/slug/GCP-1?daoId=…`, `/v2/members?daoId=…&pluginAddress=0x59e2…Efd8`
