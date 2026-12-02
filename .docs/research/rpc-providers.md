# Public RPC provider research (2026-12-01)

**Method.** A probe ran our actual workload against 24 keyless mainnet endpoints, taken from the Chainlist registry plus known providers. Endpoints with embedded third-party API keys and endpoints flagged `tracking: yes` were excluded. It ran twice, on 2026-12-01, from this development sandbox. Tests per endpoint:

1. **Batch:** a JSON-RPC batch of `[eth_getBlockByNumber('finalized'), eth_blockNumber]` (needed for one-request syncs).
2. **12 h logs:** `eth_getLogs` for our 6 contracts over the last 3,700 blocks, up to `'finalized'` (one A1 run).
3. **Historic logs:** `eth_getLogs` over blocks 26,329,757–26,339,757 (10k blocks of backfill; the right answer is 43 logs).
4. **Multicall:** Multicall3 `canExecute` at `blockTag: 'finalized'` (A1/A2 lifecycle reads).

**Results** (✓ = both runs; "1/2" = one run):

| Endpoint | Batch | 12 h logs | Historic logs | Multicall | Latency | Notes |
|---|---|---|---|---|---|---|
| **ethereum-rpc.publicnode.com** | ✓ | ✓ | ✗ archive needs a token | ✓ | 235–303 ms | Allnodes; `tracking: none`. Fastest. Full steady-state support. |
| **eth.api.pocket.network** | ✓ | ✓ | ✓ (43 logs) | ✓ | 608–1094 ms | POKT decentralised network; `tracking: none`. The only endpoint that passed everything both times. |
| ethereum.public.blockpi.network | ✓ | ✓ | ✗ (5k-block limit; chunkable) | ✓ | 551–767 ms | `tracking: limited`. Good third option. |
| rpc.mevblocker.io | ✓ | ✓ | ✓ | 1/2 | 292–475 ms | 10k-block limit. Its multicall failed on the rapid second run. |
| rpc-eth.blockmachine.io | ✓ | ✓ | ✗ (10k max; chunkable) | ✓ | 236–723 ms | Unknown operator; passed, but no track record. |
| xrpc.cl/eth | ✓ | ✓ | ✗ (backend syncing) | ✓ | 462–839 ms | Inconsistent backend. |
| rpc.flashbots.net | ✓ | ✗ 2,000-block max | ✗ | ✗ | ~200–400 ms | Multicall failed. |
| eth.blocktailor.com | ✓ | ✗ 1,000 max | ✗ | ✓ | | |
| eth.drpc.org | ✓ | ✗ 100 max (free) | ✗ | 1/2 | | |
| public.1rpc.io, ethereum-public.nodies.app | ✓ | ✗ 50 max | ✗ | 1/2 · ✓ | | |
| eth.blockrazor.xyz, ethereum-json-rpc.stakely.io | ✓ | ✗ 25 max | ✗ | ✓ | | |
| eth-mainnet.public.blastapi.io | ✓ | ✗ 10 max | ✗ | ✓ | | |
| ethereum-mainnet.rpc.thyme.sh | ✓ | ✗ (128-block history, 5 units/s) | ✗ | ✓ | | |
| eth.meowrpc.com | ✓ | ✗ `eth_getLogs` unsupported | | | | rate-limited (429) |
| eth.merkle.io | 1/2 | ✗ rate limited | ✗ | ✗ | | |
| api.zan.top | ✓ | ✗ | ✗ | ✗ | | errors without message |
| eth.api.onfinality.io, rpc.ankr.com | ✗ | | | | | require an API key |
| eth.llamarpc.com (HTTP 525), rpc.nodeflare.app (403), rpc.polysplit.cloud (HTML), 0xrpc.io (fetch failed) | ✗ | | | | | 525/403/HTML came from the servers; "fetch failed" is inconclusive from the sandbox |

**Choice:**

- **Primary: PublicNode.** It passed the whole steady-state workload (A1 + A2) on both runs, has the lowest latency, comes from an established operator, and has no tracking.
- **Secondary: Pocket Network.** It passed everything, including historic logs, on both runs. It is run by a different organisation on decentralised infrastructure, so its failures shouldn't correlate with PublicNode's.
- **Backfill** (one-time, about 208k blocks): Pocket with adaptive chunking. A test backfill took 23 calls and 17 s, including one 1,000-block limit from a different Pocket backend. Blockscout's per-address log API is the fallback. PublicNode can't serve it (archive token required beyond roughly 10–40k blocks).
- **Steady state** (A1 every 12 h, about 3,600 blocks): both providers, with logs compared between them (§13 rule 5).

**Caveats:**

- Limits vary between requests to the same provider (Pocket routes each request to a different backend), so the code never relies on a fixed chunk size.
- Public endpoints have no SLA, and limits can change without notice. That's why there are two providers, Blockscout as a log fallback, and clear "data as of" display when both fail.
- These results come from one sandbox IP, so they say nothing about long-term uptime. Re-run the same probe from a preview Worker before the cut-over (build step 6), and log per-provider failures in `sync_state.last_error`.
- If a provider tightens its limits, swap the URL in `RPC_URLS` (a config var, no code change). BlockPI and MEV Blocker are tested alternates.

## Follow-up checks (2026-12-01/02)

- Pocket's range limit varies per request (a different backend refused >1,000 blocks after two 10k successes). Use adaptive chunking.
- Both PublicNode and Pocket answer browser preflights (`access-control-allow-origin` set) and serve `eth_getBlockReceipts`, so the reader-side validator can call them directly.
- Blockscout's `/api/eth-rpc` does not implement `eth_getBlockReceipts` (`-32601`); use it for headers and its REST API for per-address log lists.
- `eth_getProof` works only at `latest` on both providers ("maximum proof window").
