# Querying chain data efficiently and with little trust: research notes (2026-12-01)

Labels: **[V]** = verified today against an npm registry entry, source code, docs page, or a live RPC probe. **[I]** = inferred or from prior knowledge, not re-checked.

## 0. Key findings

1. **Keyless public RPCs keep only a short window of state and history.** I probed both on 2026-12-01; both run reth (PublicNode `reth/v2.11.0`, Pocket `reth/v2.10.1`) [V].
   - **`eth_getProof` works only at `latest`.** Even 10 blocks back, or the `finalized` tag, returns `4444 "distance to target block exceeds maximum proof window"`. This is reth's default: `DEFAULT_ETH_PROOF_WINDOW = 0` ([reth constants.rs](https://github.com/paradigmxyz/reth/blob/main/crates/rpc/rpc-server-types/src/constants.rs)) [V]. Any light client that checks `eth_call` by fetching `eth_getProof` at its own verified (slightly lagging) block will fail against these endpoints [I, strongly implied].
   - **PublicNode `eth_getLogs`.** Requests reaching back past roughly 10k–40k blocks fail with `-32602 "Archive requests require a personal token"`. The cutoff is inconsistent between requests, which points to load-balanced backends. Width is not the issue: a 10k-block recent range worked [V].
   - **Pocket `eth_getLogs`.** It served old ranges (block 16M). Errors seen: "max 10001 blocks" from one backend and "max block range 100000" from another, so the limit depends on which backend answers. `eth_getBlockReceipts` on old blocks also worked [V].
2. **No JS light client gives you completeness for `eth_getLogs` and works cheaply in a Cloudflare Worker.** Colibri is the only one with a logs *completeness* proof and verified historical (older than about 27 h) data, but it relies on a Colibri prover service.
3. **What to do now:** index with viem `getLogs` (address plus topic0 OR filter, chunked, `toBlock: 'finalized'`, nothing to handle for reorgs). In the browser, check each record by recomputing `receiptsRoot` from `eth_getBlockReceipts`, and have two or more independent providers agree on the block hash. Offer Colibri as the "fully trustless" option.

## 1. Light clients

### a16z Helios: `@a16z/helios` 0.12.1 (published 2026-11-25) [V]
- **Build** [V]: Rust compiled to WASM with wasm-pack (`--target web`), wrapped in TypeScript. The package ships ESM and UMD builds. `pkg/index_bg.wasm` is 2.67 MB, and `dist/lib.mjs` is 3.6 MB because the WASM is inlined as base64.
- **Browser** [V]: The README shows npm, unpkg ESM and UMD usage, through `createHeliosProvider(config, 'ethereum')`, which returns an EIP-1193 provider, then `waitSynced()`. Networks: mainnet, sepolia, hoodi, plus OP Stack chains ([helios-ts README](https://github.com/a16z/helios/tree/master/helios-ts)).
- **Cloudflare Workers** [I]: Workers block compiling WASM from runtime bytes. You must import a `.wasm` module statically, so the inlined-base64 build will probably fail unless you rebuild Helios with a Workers-compatible WASM import. Worker size limits apply as well (3 MB compressed on the free plan, 10 MB on paid).
- **Configuration** [V]: needs `executionRpc` (it must support `eth_getProof`), `consensusRpc` (a Beacon light-client API; the default is `https://www.lightclientdata.org`, and Nimbus is recommended), and a weak-subjectivity `checkpoint`. The checkpoint is the beacon block root of the first slot of a finalized epoch, ideally less than two weeks old ([README](https://github.com/a16z/helios)).
- **Methods** [V]: 33 in [rpc.md](https://github.com/a16z/helios/blob/master/rpc.md), including `eth_call`, `eth_getProof`, `eth_getLogs`, `eth_getTransactionReceipt` and `eth_getBlockReceipts`.
  - `eth_call` runs in local revm against state proven with `eth_getProof`.
  - `eth_getLogs` (source: `core/src/execution/providers/rpc.rs`, commit 77a88ee, 2026-11-25) fetches `eth_getBlockReceipts` for every block that appears in the response. It checks the receipts against the verified header and requires each log to match exactly. It also checks the logs against the filter.
  - **This is soundness only, not completeness.** If the RPC leaves a log out, Helios does not notice.
- **Historical blocks** [V]: Blocks older than the light client's head are verified through EIP-2935, which keeps 8191 block hashes, so only about 27 h of history. Older blocks cannot be verified [I, from code].
- **Maintenance** [V]: active (commit on 2026-11-25) and unaudited according to the README disclaimer.

### Corpus.core Colibri: `@corpus-core/colibri-stateless` 3.2.1 (published 2026-11-21) [V]
- **Build** [V]: portable C core, compiled to WASM for browsers (`c4w.wasm`, 1.45 MB) and to native N-API addons for Node. It exposes an EIP-1193 provider, so it plugs into viem with `custom(colibri)`. Strategies: `VerifiedOnly`, `VerifyIfPossible` and `WarningWithFallback`. You can plug in your own `cache` ([JS binding docs](https://corpus-core.gitbook.io/specification-colibri-stateless/developer-guide/bindings/javascript-typescript)).
- **Prover service** [V]: Proofs normally come from a remote prover. The default is `https://mainnet.colibri-proof.tech`; you can also self-host `ghcr.io/corpus-core/colibri-prover`. The prover is not trusted, but you depend on it being up. Modes: `local`, `remote`, `hybrid`, `proxy`, `light_client`. Bootstrap uses a trusted checkpoint or a ZK proof of the sync committee.
- **Licence** [V]: the core is MIT. The server code is PolyForm Noncommercial or commercial.
- **Methods** [V]: `eth_call` via a Call Proof, which proves every account and storage slot the call touches. Also `eth_getLogs`, receipts, transactions, blocks, balance, code, storage and `eth_getProof`. Filters and subscriptions are not supported.
  - **Logs** ([spec](https://corpus-core.gitbook.io/specification-colibri-stateless/specifications/ethereum/logs-proof)): each log gets a receipt-trie proof against `receiptsRoot` in a verified block, but `logIndex` is not yet verified.
  - **Completeness**: a separate `EthLogsCompletenessProof` covers a block range. For each block it uses either a **bloom check** (the header is proven through the parentHash chain, and the query blooms are not a subset of `logsBloom`) or **FullReceipts** (rebuild the receipts trie and compare it with `receiptsRoot`).
- **Historical data** [V]: data older than 8192 blocks is verified through beacon `historical_summaries` proofs ([repo](https://github.com/corpus-core/colibri-stateless)).
- **Workers** [I]: it depends on how the WASM is loaded. Test before relying on it.
- **Maturity** [V]: small project (37 stars, 104 open issues) but released often.

### ChainSafe Lodestar prover: `@lodestar/prover` 1.43.0 (published 2026-05-20) [V]
- **API** [V]: `createVerifiedExecutionProvider(provider, {transport: LCTransport.Rest, urls, network, wsCheckpoint})`. It wraps web3.js, ethers or any EIP-1193 provider, and can also run as a CLI proxy.
- **Verified methods** [V]: `eth_getBalance`, `eth_getCode`, `eth_call`, `eth_estimateGas` (through `@ethereumjs/vm` v6), `eth_getBlockByHash` and `eth_getBlockByNumber`. **`eth_getLogs`, `eth_getTransactionReceipt` and `eth_getStorageAt` are all still "Todo"**, and batch requests are not supported. It needs `eth_getProof`. `MAX_PAYLOAD_HISTORY = 32`, so only very recent blocks can be checked ([README in npm tarball](https://cdn.jsdelivr.net/npm/@lodestar/prover@1.43.0/README.md)).
- **Status** [I]: maintained as part of the Lodestar monorepo, but this package changes slowly. Not a good fit for verifying logs.

### Others
- **Nimbus verified proxy** [V/I]: written in Nim, distributed as a Docker image or binary, with no JS or WASM build. A tracking issue lists `eth_call` and `eth_getLogs` verification as in progress ([nimbus-eth1 #3101](https://github.com/status-im/nimbus-eth1/issues/3101)).
- **Kevlar** [I]: a CLI wrapper around the Lodestar light client. Effectively superseded by `@lodestar/prover`.
- **Portal Network (Fluffy, Trin)** [I]: history network with headers and receipts, plus header accumulators. Useful in principle for proving old receipts, but there is no production JS client.
- **EIP-7745 (log index to replace the bloom)** [I]: a draft that would allow provable, complete log queries. Not live.

## 2. viem features for efficient reads (viem 2.58.8 latest; 3.0.0-next in progress) [V]
- **`multicall`** ([docs](https://viem.sh/docs/contract/multicall)): uses `chain.contracts.multicall3`, which on mainnet is `0xcA11bde05977b3631167028862bE2a173976CA11` [I, the standard address]. Options:
  - `deployless: true` works without a Multicall3 deployment.
  - `allowFailure` defaults to `true`.
  - `batchSize` is a calldata byte cap, default 1024.
  - `blockNumber` or `blockTag` (including `safe` and `finalized`).
  - You can also set `createPublicClient({ batch: { multicall: true } })` to merge separate `readContract` calls automatically.
- **Deployless reads** ([call docs](https://viem.sh/docs/actions/public/call)): `code` (bytecode plus `data`) or `factory`/`factoryData`, also available on `readContract`. This lets one `eth_call` run a custom "lens" contract that gathers all DAO state (plugins, permissions, settings) at a pinned block.
- **`stateOverride`**: per-address `balance`, `nonce`, `code`, `state` and `stateDiff`.
- **EIP-1898**: `call` accepts `blockHash` plus `requireCanonical`, which pins reads to the exact block you indexed.
- **JSON-RPC batching** ([http transport](https://viem.sh/docs/clients/transports/http)): `http(url, { batch: { batchSize: 1000, wait: 0 } })`, with `retryCount` 3 and `retryDelay` 150 ms. Some public RPCs reject or throttle large batches, so keep batches small (for example 10–50) [I]. Use the `fallback([...])` transport to rotate between PublicNode and Pocket [I].
- **`getLogs`** ([docs](https://viem.sh/docs/actions/public/getLogs)): `address` can be an array. `events: [...]` builds a topic0 OR filter, but you then **cannot add `args` filters**. `fromBlock`/`toBlock` accept a bigint or a tag (`safe`, `finalized`). `blockHash` cannot be combined with a range. Use `strict` to drop logs that don't match the ABI.
- **`eth_getBlockReceipts`** [I]: call it with `client.request({ method: 'eth_getBlockReceipts', params: [blockHashOrNumber] })` if your viem version has no first-class action for it.

## 3. JSON-RPC semantics that matter
- **Block tags** ([execution-apis](https://github.com/ethereum/execution-apis)) [V]: `finalized` means "cannot be re-orged outside of manual intervention", and `safe` means safe "under honest majority and certain synchronicity assumptions". If a tag cannot be resolved, the node responds as it does for an unknown block. `finalized` trails the head by about 2 epochs (about 13 min) [I].
- **`eth_getLogs` filter** [V]: the spec has two forms, a block range or `blockHash`. A `blockHash` query is unaffected by reorgs: it errors or returns that exact block's logs, which suits re-checking a single record.
  - **Topics** [I, standard behaviour]: matched by position. `null` is a wildcard, and an array in a position means OR within that position. Positions are combined with AND.
  - **Address** [I, standard behaviour]: an array means OR.
- **Provider limits** [V, from the probes above]: limits differ by provider and by backend, and include block width, result count, response size and history depth. Write code that shrinks the range when it gets an error, rather than hard-coding one number. Background: [SQD on getLogs limits](https://sqd.dev/learn/eth-getlogs-limits/), [Chainstack](https://docs.chainstack.com/docs/understanding-eth-getlogs-limitations) (recommends at most 5k blocks).
- **`eth_getBlockReceipts`** [V]: in the execution-apis spec (`src/eth/block.yaml`). It returns every receipt in a block. From those you can recompute `receiptsRoot` (a Patricia trie keyed by RLP(index)) and compare it with the header, which proves both inclusion *and* completeness for that block. The Envio post ([Sep 2026](https://dev.to/envio/nodes-silently-miss-events-1jk0)) documents real cases of nodes silently dropping logs (Nethermind, Erigon, geth). This is the reason to cross-check [V].
- **Can the logs bloom prove absence?** Yes, for one block, provided the header is authenticated.
  - Every log adds its address and each of its topics to the block's 2048-bit `logsBloom`. Each item sets 3 bits taken from its keccak hash.
  - A bloom filter has **no false negatives**. If any of the 3 bits for your address (or for every topic0 alternative) is unset, the block *cannot* contain a matching log. Check this against a header whose hash you have verified.
  - If all the bits are set, that may be a false positive. Busy mainnet blocks often have heavily saturated blooms [I], so you then need the full receipts and the `receiptsRoot` check.
  - Proving a whole range this way needs every header in the range to be authenticated, through a parentHash chain, EIP-2935 (last 8191 blocks), or `historical_summaries`. This is the design of Colibri's completeness proof.
  - Pre-merge history expiry (EIP-4444, partial history) means old bodies and receipts may be missing on some nodes [I]. Aragon OSx deployments are post-merge, so this is unlikely to matter.

## 4. Indexer practice for small contract sets [mostly I]
- **Filter on the server side** by `address` (the DAO, its plugins and the PluginRepo or registry) plus a topic0 OR list. Add plugin addresses as they are found from `InstallationApplied`; Ponder calls this pattern "factory" sources.
- **Chunk adaptively**: start at about 5k–10k blocks, halve on range or size errors, grow again on success. Ponder, rindexer and Envio all do some version of this.
- **Handle reorgs with finality**: index only up to `finalized`, which needs no reorg logic. Optionally show a "pending" tail from `safe`/`latest`, keyed by `blockHash` and re-checked later. Ponder and The Graph keep reorg-aware caches only for blocks that are not yet final.
- **Cache RPC responses** for finalized blocks forever, keyed by method, params and block hash. This is Ponder's RPC request cache; in a Worker it could be KV, R2 or D1. Store `blockNumber`, `blockHash`, `txHash`, `logIndex` and the raw log so records can be re-verified.
- **`eth_getBlockReceipts` instead of per-transaction `eth_getTransactionReceipt`** when you need receipts. Ponder and Envio HyperSync use whole-block ingestion with root checks.
- **Keep a cursor and checkpoint** (last finalized block processed) and make writes idempotent with `(blockHash, logIndex)` as the key.
- **Cross-check providers**: compare log counts per chunk between PublicNode and Pocket. PublicNode's keyless endpoint cannot backfill old ranges, so use Pocket or a keyed archive for historical backfill.

## 5. Suggested design for the "validate this record" tool
1. **Basic check, works everywhere.** Steps:
   - Fetch the header by `blockHash` from two or more independent RPCs and confirm they agree and that the block is ≤ `finalized`.
   - Fetch `eth_getBlockReceipts(blockHash)` and recompute `receiptsRoot`, using `@ethereumjs/trie` or a small MPT routine.
   - Recompute the block hash from the RLP header.
   - Find the log at `(txIndex, logIndex)`.

   This proves inclusion and completeness *within that block*. Trust is reduced to "providers agree on the block hash", not to a light client.
2. **Fully trustless option.** Colibri in the browser (`custom(colibri)` in viem, `VerifiedOnly`), for log, receipt and `eth_call` proofs including historical data. Accept the dependency on its prover and the roughly 1.5 MB WASM.
3. **Avoid relying on Helios or Lodestar prover for historical records.** Both are limited to recent history, and `eth_getProof` on keyless reth endpoints works only at `latest`.
