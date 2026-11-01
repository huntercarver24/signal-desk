# plugin-signal-desk (ElizaOS)

The Signal Desk feeds as ElizaOS actions: new pump.fun coins matched to what is trending on Google Trends and Polymarket, paid per call with x402 (USDC on Base) or with a free-call voucher, plus a free preview that is 30 minutes late.

| Name | Kind | Price | What the agent gets |
|---|---|---|---|
| `SIGNAL_DESK_TRENDS` | action | $0.01 | Live topics, strongest first, with velocity, a headline, and how many new coins already match each. Sports are left out. |
| `SIGNAL_DESK_LAUNCHES` | action | $0.005 | pump.fun launches from the last N minutes (default 30). By default only coins named after a live topic; ask for "all launches" for every one. Each comes with its creator's 7-day launch count. |
| `SIGNAL_DESK_RADAR` | provider | free | Topics and trend-named coins as they were 30 minutes ago. |

Data only. Nothing here rates or recommends a coin.

## Settings

| Setting | Needed | Meaning |
|---|---|---|
| `SIGNAL_DESK_VOUCHER` | one of these two | A free-call code (`sdv_...`). Spent first. [Ask for one](https://github.com/huntercarver24/signal-desk/issues). |
| `SIGNAL_DESK_PRIVATE_KEY` | one of these two | A 0x-prefixed key for a wallet holding USDC on Base. Used to pay per call with x402. Use a wallet that holds only a few dollars. |
| `SIGNAL_DESK_MAX_USD_PER_CALL` | no | The most one call may cost, default `0.01`. A higher quoted price is refused before anything is signed. |
| `SIGNAL_DESK_BASE_URL` | no | Defaults to `https://x402-paywall.huntercarver24.workers.dev`. |

Without a voucher or a key, the two paid actions stay hidden and only the free provider runs. A call the service cannot answer is never charged, for example while a feed is paused.

## Install

The npm package is not published yet. Until it is, build it from this repository:

```bash
git clone https://github.com/huntercarver24/signal-desk
cd signal-desk/eliza && npm install && npm run build
```

Then add it to your agent from that folder, for example `bun add ../signal-desk/eliza`, and list it in the character:

```json
{ "plugins": ["plugin-signal-desk"], "settings": { "secrets": { "SIGNAL_DESK_VOUCHER": "sdv_..." } } }
```

Built against `@elizaos/core` 1.7.2. `npm test` runs the payment paths against a fake service, including a real x402 signature with a throwaway key.
