# sb.dao.eth (SuperBenefit): on-chain governance and how to fetch it

Researched 2026-12-01 (chain head about block 26,536,7xx). Legend: **[V]** = verified (on-chain via eth_call/getLogs, or directly observed in the API response). **[I]** = inferred.

## 1. Addresses

| Thing | Address | Notes |
|---|---|---|
| DAO (sb.dao.eth) | `0x652Bfd63FE50Ea2F6D0163a7FAF1E8f21C2870CD` | [V] ENS resolves here (viem getEnsAddress + api.ensideas.com). No reverse record. OSx `protocolVersion` 1.4.0. ERC-1967 impl `0x58C1F7Bc62Bb63fb137bc8F6d8ea6321a0501d29`. Created at block 26329757. |
| Admin plugin (slug `admin`) | `0x2333d0fFd18B4672418b2649753CF04c11E7c6d2` | [V] EIP-1167 clone of `0xdB3c40bb17e9AD1f51178AF5A66eF32d19176A1c`. Release 1 build 2. Has EXECUTE on the DAO with no condition. |
| Multisig "General Circle" (slug `gcp`, key GCP) | `0x05e781bDa6365D97bF80bF053E39d9490D1e6020` | [V] ERC-1967 proxy, impl `0x517BD0E1fbE9dDf828fD139b19CF9F434Da94371`, Multisig r1 b3. `multisigSettings` = onlyListed=true, minApprovals=3. `addresslistLength` = 6. Has EXECUTE on the DAO with no condition. |
| Multisig "Operational Governance" (slug `cell`, key CELL) | `0xEbfE24114B17c662181447AE7176063c09148bf7` | [V] Same impl. onlyListed=true, minApprovals=2, 2 members. Has EXECUTE on the DAO with no condition. |
| TokenVoting "Community Governance" (slug `sbp`, key SBP) | `0x59e266D8d2715773ec640Dd7B1EDaC507929Efd8` | [V] ERC-1967 proxy, impl `0x29C850A818db6d4883d00e27d4Cad54f45Bb5057`, TokenVoting r1 b5 (setup repo `0xb7401cD221ceAFC54093168B814Cc3d42579287f`). Installed in tx `0xed6a9959…f4` at block 26530790. |
| Governance token SPRB v2 | `0x55f4a38deB10823eBcd01433df4ed037733C2268` | [V] EIP-1167 clone of `0xd20ba7026aE8ea68BE846Ab790E69e888fEC125c`, deployed in the same TokenVoting install tx (so this is a **new GovernanceERC20 minted at install**, not an imported token). |
| TokenVoting EXECUTE condition (execute-selector) | `0x42560Cc7427B3814B5E32B3172B3DB781fa8337e` | Backend reports it allows only selector `0xee57e36f` = `setMetadata(bytes)` [V selector hash] on target = the DAO, chainId 1. [V] On-chain `hasPermission(DAO, TV, EXECUTE, 0x)` = false, while the GC multisig's = true. |
| TokenVoting CREATE_PROPOSAL condition (voting-power) | `0x9A89fDC585cBA59C27A6C33191DaF3288c6670Ad` | Backend: minVotingPower 10,000 SPRB. |
| GC / CELL CREATE_PROPOSAL conditions (membership) | `0xa4d6877759DAeE284eF541a04CEDb915e027fF6D` / `0x9C1791393F8eBecef9D752bbad5b4645c8378181` | Backend: listed members only. |
| DAO creator | `0x042711077275b356E979F0a39f3BE2C3ADC2A0f7` | Also an admin and a GC signer. |

**What "-sbp" means.** [V] Each plugin's backend record has a `slug` that is its `processKey` in lowercase (`admin`, `gcp`, `cell`, `sbp`). Proposal slugs are `<PROCESSKEY>-<incrementalId>`: `GCP-1` and `ADMIN-1` resolve, and `SBP-1` returns `proposalNotFound`. [I] The app's query parameter `?proposals=<pluginAddress>-<slug>` selects the proposal list (process tab) for one plugin. It is not an ENS subdomain. The ENS-style plugin repo subdomains are a separate field, `subdomain` (`token-voting`, `multisig`, `admin`).

## 2. Governance structure

- **Admin** (2 members: `0x6C7c3806B3CaE601b1D99c017E4592753ba8D41e` and `0x0427…A0f7`). Each holds EXECUTE_PROPOSAL on the admin plugin, and the admin plugin holds unconditional EXECUTE on the DAO. Either admin alone can execute anything. [V via the backend permissions endpoint. The hasPermission calls were not repeated for this plugin.] The 4 executed proposals were all admin proposals ("Update admins", then "Apply plugin installation" ×3).
- **General Circle multisig.** 3 of 6 listed signers: `0xfC46…5410`, `0xA589…B961`, `0x97f7…eE54`, `0x6C7c…8D41e`, `0x66Ab…8fF1`, `0x0427…A0f7`. Unconditional EXECUTE on the DAO. Proposal `GCP-1`, "Switch rather's GC signer addresses" (calls `addAddresses`), had 1 approval and was not executed when checked.
- **Operational Governance multisig.** 2 of 2: `0xCa363A9dc7A2b39F985524bEE7689D27929a8D41` and `0x92bdfD6E5471143B0fd315681939C9e79F7CE2f4`. Unconditional EXECUTE.
- **Community Governance (TokenVoting).** votingMode=2 (VoteReplacement), supportThreshold=500000 (50%), minParticipation=100000 (10%), minDuration=1209600 s (14 days), minProposerVotingPower=10,000 SPRB [all V on-chain]. **The EXECUTE permission is limited to `setMetadata` on the DAO**, which makes this body effectively a signalling process with no treasury power. That is [V] as permission data from the backend plus on-chain behaviour that matches it; the condition contract's ABI was not decoded. 0 SBP proposals so far.
- The DAO holds MINT_PERMISSION on the token, so new SPRB can only be minted through a DAO action [V backend permissions].
- **No staged-proposal (SPP) plugin, no Lock-to-Vote, no ve plugin.** Every plugin has `stages: []` and `subPlugins: []` [V].
- Backend metrics: proposalsCreated 5, executed 4, members 61 (unique across all bodies), tvlUSD 0.

## 3. Token SPRB v2

[V on-chain] name "SuperBenefit Governance v2", symbol SPRB, decimals 18, totalSupply 518,039.54 SPRB (518039540000000000000000). Supports ERC165 and IVotes (`0xe90fb3f6`); `CLOCK_MODE` = `mode=blocknumber&from=default`; `dao()` = the DAO; has `getVotes`, `getPastVotes`, `getPastTotalSupply` and `delegates`. This is Aragon's **GovernanceERC20** (ERC20VotesUpgradeable, which self-delegates on receipt).

**Holders [V].** A Transfer log scan from block 26529792 to latest found 57 Transfer events, all mints (from 0x0) in block 26530790, plus 57 DelegateChanged events. That gives **57 holders**, whose balances sum exactly to totalSupply. Everyone is self-delegated (votingPower = balance). There have been no transfers since the install. Largest holder: `0x731c837121C15e1e7e3cfc0E2588f4d0B35FdD48` with 130,000 SPRB.

How to enumerate holders:
1. **Aragon backend members endpoint** (below): paginated, includes votingPower and delegation counts. This is the easiest option.
2. **Transfer log scan** from the token's creation block (26530790). ethereum-rpc.publicnode.com served `eth_getLogs` for recent ranges without a key. It returns 403 "Archive requests require a personal token" when the range starts too far back. Other free RPCs cap the block range (drpc 100 blocks, 1rpc 50, flashbots 2000). Because the token is new, a scan starting at 26530790 is cheap.
3. Etherscan, Alchemy or Moralis token-holder APIs (need a key; not tested). Note: the backend `/v2/tokens` returns `holders: 0`, so don't use that field.

## 4. Aragon backend API

- The real backend host is server-side only. `ARAGON_BACKEND_URL` and `NEXT_SECRET_ARAGON_BACKEND_API_KEY` are server env vars in github.com/aragon/app (`apps/app/src/modules/application/utils/proxyBackendUtils`). `app-backend.aragon.org` returned 502 when called directly [I: probably that host, needing the key].
- **Usable public proxy [V]: `https://app.aragon.org/api/backend` + path.** The Next.js route `/api/backend/[...url]` forwards GET requests to the backend with the API key added. It worked from curl with no special headers. Response headers: `access-control-allow-origin: *`, served by Vercel, `cache-control: max-age=0`. This is an undocumented internal API, so it may change or start blocking bots (POSTs already go through Vercel BotID).
- The API version is `v2` in production (`NEXT_PUBLIC_API_VERSION=v3` is used in dev/staging).
- daoId format: `ethereum-mainnet-0x652Bfd63FE50Ea2F6D0163a7FAF1E8f21C2870CD`.
- Pagination: `page` (1-based) and `pageSize` (**max 50**; larger values return 400 `badParams`). Paginated responses look like `{metadata:{page,pageSize,totalPages,totalRecords}, data:[...]}`.

| Purpose | GET (prefix with `https://app.aragon.org/api/backend`) |
|---|---|
| DAO by ENS | `/v2/daos/ethereum-mainnet/ens/sb.dao.eth` |
| DAO by id | `/v2/daos/ethereum-mainnet-0x652B…70CD` |
| Plugin details (incl. setup repo, condition types) | `/v2/plugins/by-dao/ethereum-mainnet/0x652B…70CD/details` (returns a plain array) |
| Permissions | `/v2/permissions/ethereum-mainnet/0x652B…70CD?pageSize=50` (29 rows; default pageSize is 10) |
| Proposals | `/v2/proposals?daoId=<id>&pageSize=50[&pluginAddress=0x..][&isExecuted=][&onlyActive=][&sort=&order=]` |
| Proposal by slug | `/v2/proposals/slug/GCP-1?daoId=<id>` |
| Proposal actions (decoded) | `/v2/proposals/<proposalId>/actions` |
| Votes | `/v2/votes?proposalId=<id>&pluginAddress=0x..&network=ethereum-mainnet&pageSize=50` |
| Members of a body | `/v2/members?daoId=<id>&pluginAddress=<plugin>&page=1&pageSize=50` |
| One member | `/v2/members/<addr>?daoId=<id>&pluginAddress=<plugin>` |
| Token | `/v2/tokens/ethereum-mainnet/0x55f4…2268` |
| (App route) token-voting members | `https://app.aragon.org/api/governance/token-voting/members?daoId=<id>&pluginAddress=0x59e2…Efd8&page=1&pageSize=N` (reports `"source":"backend"`) |

Other paths in the bundle and repo: `/v2/policies/:network/:dao` (returned `[]`), `/v2/daos/member/:address`, `/v2/assets`, `/v2/transactions`, `/v2/contract/:network/:address`, `/v2/proposals/can-create-proposal`, `/v2/members/:addr/:plugin/exists`.

### Response shapes (trimmed, real data)

DAO (`/v2/daos/.../ens/sb.dao.eth`):
```json
{"id":"ethereum-mainnet-0x652B…70CD","network":"ethereum-mainnet","address":"0x652B…70CD","ens":"sb.dao.eth","subdomain":"sb",
 "name":"SuperBenefit","description":"A purpose-aligned network…","avatar":"ipfs://QmVsAA9…","metadataIpfs":"ipfs://QmQHaP…","version":"1.4.0",
 "metrics":{"tvlUSD":0,"proposalsCreated":5,"proposalsExecuted":4,"uniqueVoters":1,"votes":1,"members":61},
 "links":[{"name":"Website","url":"https://superbenefit.org/"}],"creator":{"address":"0x0427…A0f7"},
 "plugins":[{"address":"0x59e2…Efd8","interfaceType":"tokenVoting","release":"1","build":"5","subdomain":"token-voting",
   "name":"Community Governance","processKey":"SBP","slug":"sbp","tokenAddress":"0x55f4…2268","isProcess":true,"isBody":true,
   "conditionAddress":"0x4256…337e","proposalCreationConditionAddress":"0x9A89…70Ad",
   "settings":{"votingMode":2,"supportThreshold":500000,"minParticipation":100000,"minDuration":1209600,
     "minProposerVotingPower":"10000000000000000000000","stages":[],
     "token":{"address":"0x55f4…2268","name":"SuperBenefit Governance v2","symbol":"SPRB","decimals":18,
              "totalSupply":"518039540000000000000000","mintableByDao":true,"isGovernance":true,"hasDelegate":true}},
   "subPlugins":[]},
  {"address":"0x05e7…6020","interfaceType":"multisig","name":"General Circle","processKey":"GCP","slug":"gcp",
   "settings":{"onlyListed":true,"minApprovals":3,"stages":[]}}, "…cell, admin…"]}
```
Members, TokenVoting (`totalRecords` 57):
```json
{"metadata":{"page":1,"pageSize":50,"totalPages":2,"totalRecords":57},
 "data":[{"address":"0x731c…FdD48","tokenBalance":null,"votingPower":"130000000000000000000000",
          "metrics":{"voteCount":0,"proposalCount":0,"firstActivity":26530790,"lastActivity":26530790,"delegationCount":1}}]}
```
(`tokenBalance` is null in the list. The single-member endpoint fills in `tokenBalance` and `currentDelegate`.)
Members, multisig or admin: `{"address":"0x…","metrics":null,"firstActivity":…,"lastActivity":…}`.
Proposal (list item):
```json
{"id":"<txHash>-<pluginAddress>-<proposalIndex>","incrementalId":1,"proposalIndex":"1800…1122","pluginAddress":"0x05e7…6020",
 "pluginSubdomain":"multisig","pluginInterfaceType":"multisig","title":"Switch rather's GC signer addresses","summary":"…","description":"…",
 "startDate":1796070443,"endDate":…,"metadataUri":"ipfs://…","creator":{"address":"0x…"},
 "executed":{"status":false,"transactionHash":null,"blockNumber":null,"blockTimestamp":null},
 "metrics":{"totalVotes":…,"votesByOption":[]},"settings":{…,"historicalMembersCount":6},"hasActions":true,
 "isSubProposal":false,"subProposals":[],"stageExecutions":[],"results":[]}
```
Permission row:
```json
{"permissionId":"0xbf04…(EXECUTE_PERMISSION)","whoAddress":"0x59e2…Efd8","whereAddress":"0x652B…70CD",
 "conditionAddress":"0x4256…337e","condition":{"conditionType":"execute-selector","selectors":["0xee57e36f"],"targets":["0x652B…70CD"],"chainIds":[1]},
 "who":{"label":"Community Governance","layer":"processInternal",…},"where":{…},"conditionEntity":{…}}
```
Permission-id hashes [V keccak]: EXECUTE `0xbf04b448`, CREATE_PROPOSAL `0x8c433a4c`, EXECUTE_PROPOSAL `0xf281525e`, SET_METADATA `0x4707e94b`, SET_TARGET_CONFIG `0x568cc693`, UPDATE_MULTISIG_SETTINGS `0xb1750e46`, UPDATE_VOTING_SETTINGS `0xbba35d41`, MINT `0xb737b436`, ROOT `0x815fe80e`, UPGRADE_DAO `0x1f53edd4`, MANAGE_SELECTORS `0x485a22b4`.

## 5. Fetching directly on-chain (no Aragon API)

These calls work against any mainnet RPC; all were checked with viem against publicnode:
- TokenVoting: `getVotingToken()`, `votingMode()`, `supportThreshold()`, `minParticipation()`, `minDuration()`, `minProposerVotingPower()`, `isMember(addr)`, `getTargetConfig()`, `dao()`, `protocolVersion()`.
- Multisig: `multisigSettings()` returns `(bool onlyListed, uint16 minApprovals)`, `addresslistLength()`, `isListed(addr)`. Enumerating multisig members needs `MembersAdded`/`MembersRemoved` event logs or the backend.
- `proposalCount()` **reverts** (custom error `0x1bebc115`) on the OSx 1.4 plugins [V]. In 1.4, proposal IDs are hashes (e.g. `1800…1122`), not sequential numbers. Use `ProposalCreated` logs or the backend instead.
- Token: standard ERC20 + IVotes getters, plus Transfer/DelegateChanged logs for holders.
- DAO: `hasPermission(where, who, permissionId, data)`. Granted/Revoked events reconstruct the full permission table.

## 6. Caveats

- `app.aragon.org/api/backend` is an undocumented internal proxy, not a supported public API. Use it at build time, cache the results, and keep an on-chain fallback. Aragon has no officially published base URL or key for direct backend access.
- The structure is very new (DAO created at block about 26.33M; token voting installed at 26530790, around Nov 2026). Admin and the multisigs can still change it at any time. The admin plugin is a single-signer override.
- Not verified: what the condition contracts check (beyond the backend's description and the single hasPermission probe), the IPFS metadata contents, and Etherscan/Alchemy holder APIs (no key available).
- The block timestamps in the backend (e.g. 1796074151, about late Nov 2026) are consistent with "today" being 2026-12-01.
