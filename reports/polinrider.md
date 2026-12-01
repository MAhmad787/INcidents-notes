# PolinRider Malware: Analyst Notes

## 1. Overview

- **Campaign:** PolinRider, a supply-chain attack on developers.
- **Attribution:** North Korean state-linked actors, overlapping with the Contagious Interview / TasksJacker cluster.
- **Technique:** EtherHiding, which means hiding malware payloads and C2 info inside Ethereum blockchain transactions.
- **Targets:** Developers, through poisoned GitHub repos and npm packages.
- **Scale:** About 7,600+ infected GitHub repositories by late November 2026.

## 2. Timeline

| Period | Event |
|---|---|
| Feb–May 2025 | Earliest activity, including a hijacked npm maintainer account used to push 9 malicious packages. |
| Mar 2026 | Campaign publicly identified and named (675 repos). |
| Apr 2026 | Merged with Contagious Interview, growing to about 1,951 repos. |
| Sep–Nov 2026 | Shifted to Ethereum calldata payload delivery (the Python loader) and grew to 7,600+ repos. |

## 3. Initial Access

- **Hijacked accounts:** Real developer accounts taken over using credentials from fake job-interview coding tests, leaked tokens and credential stuffing.
- **Sockpuppet repos:** Fake accounts hosted cloned or AI-generated tools (trading bots, Web3 utilities) that carried the loader.
- **Planting spots:** Files that run automatically, such as `conftest.py`, `__init__.py`, `utils.py`, `.vscode/tasks.json` and config files.

## 4. Infection Chain (3 Stages)

| Stage | Source | Where the data hides | What it gives |
|---|---|---|---|
| 1 | Wallet 1 (`0x3b15…ceBC6`) | `input` (calldata) field of its transaction | About 31 KB of JavaScript payload |
| 2 | Wallet 2 (`0x1eEf…bCEF3`) | `to` (recipient address) field of its transaction | C2 server IP |
| 3 | C2 server (`95.135.181.84`) | HTTP responses at `/0x/cls` and `/0x/ls` | Final stealer and worm |

- A separate funding wallet (`0x6e82…104f`) supplies gas fees.
- Stages 1 and 2 use different wallets, different transactions and different fields.

## 5. How the Python Loader Works

1. It queries the Ethplorer API for Wallet 1's transactions.
2. It picks the latest transaction sent from that wallet.
3. It fetches the full transaction through Ethereum JSON-RPC (`eth_getTransactionByHash`).
4. It hex-decodes the `input` field into JavaScript source.
5. It writes that code to a temporary `.js` file and runs it with `node`.
6. It deletes the temporary file afterwards.

Other traits of the loader:

- **Silent failure:** Every error is swallowed (`except: pass`), so the victim sees nothing.
- **Disguised imports:** Imports use underscore aliases (`_json`, `_sp`, …) to look harmless and avoid name clashes.
- **Broken sample:** The sample has a typo in the RPC URL (`.comn`), so it would fail as written.

## 6. C2 IP Encoding Trick (Stage 2)

The attacker sends a 0-ETH transaction to a fake 20-byte address that is built from data, not a real wallet:

| Bytes | Content |
|---|---|
| 1–4 | The C2 IPv4 address |
| 5–8 | The same IP repeated, as a check |
| 9–20 | The ASCII marker `helloipbot!!` |

- **Example:** `0x5F87b554…` decodes to `95.135.181.84`.
- **Rotation:** To change the C2, the attacker sends a new transaction from the same sender. Only the `to` address changes.

## 7. Dead-Drop Resolver Concept

The malware reads its C2 address from a trusted public service (a blockchain, Pastebin, GitHub and so on) instead of hardcoding it.

**Why attackers use it:**

- No C2 IP appears in the code, which defeats static analysis.
- The traffic looks legitimate and blends in.
- The C2 can be changed instantly without re-infecting victims.
- Blockchain data is immutable, so it cannot be taken down.

**Sender wallet:** Stays fixed because it is hardcoded in the malware. A new one is created only for a new infection wave.

## 8. Evolution of Delivery Methods

- **Early 2026:** Obfuscated JavaScript in config files, pushed off-screen with whitespace padding.
- **Spring 2026:** Payloads hidden inside fake font or binary files (`.woff2`, `.ttf`), triggered through `tasks.json` or `package.json`.
- **Invisible Unicode (Trojan Source / Glassworm):** Code hidden in zero-width characters.
- **Earlier blockchain use:** TRON, Aptos, BSC and Solana served only as dead drops for C2 addresses. The payload itself still lived in the repo.
- **Late 2026:** The full payload moved on-chain. The repo keeps only a tiny, clean-looking stub, which evades file scanners.

## 9. Final Objectives (Post-C2)

- **Credential theft:** GitHub PATs, SSH keys, `.env` files, cloud and npm tokens, browser passwords and cookies, and 150+ extensions.
- **Crypto theft:** Wallet files, seed phrases and extensions such as MetaMask and Phantom.
- **Worm propagation:** Stolen GitHub or npm tokens are used to inject the loader into the victim's own repos, which infects the next victims.
- **Persistent RAT access:** Tools such as BeaverTail, InvisibleFerret and a Socket.IO RAT allow hands-on-keyboard pivoting into company networks and CI/CD pipelines.

## 10. Detection & IOCs

- **Code patterns:** `getAddressTransactions`, `eth_getTransactionByHash`, `api.ethplorer.io`, `subprocess.run(["node", ...])`, hex-to-string decoding.
- **Process behavior:** Python spawning `node` on a temporary `.js` file.
- **Network:** Unexpected traffic to blockchain APIs or RPC nodes from developer machines.
- **Indicators:** The wallet addresses and C2 IPs listed above.

## 11. Prevention & Response

**Prevention:**

- Run unknown repos and coding tests only in an isolated VM or container with no real credentials.
- Review auto-run files (`conftest.py`, `__init__.py`, `tasks.json`, setup scripts) before running a project.
- Apply egress filtering on developer and CI machines.

**If infected:**

1. Isolate the machine.
2. Treat all secrets on it as compromised and rotate them from a clean device.
3. Check your repos for injected commits.
4. Rebuild the system.

## Key Takeaway

PolinRider uses the blockchain as an unblockable, updatable delivery and C2 channel. It uses developer trust in open source as the infection vector, and it uses stolen developer tokens to spread like a worm.

> **Note:** Specific figures (repo counts, dates, wallet addresses, IPs) should be verified against the original threat-intel reports before use in a formal report.
