# Signal Desk

[![monitor](https://github.com/huntercarver24/signal-desk/actions/workflows/monitor.yml/badge.svg)](https://github.com/huntercarver24/signal-desk/actions/workflows/monitor.yml) [![Signal Desk MCP connector](https://glama.ai/mcp/connectors/io.github.huntercarver24/signal-desk/badges/score.svg)](https://glama.ai/mcp/connectors/io.github.huntercarver24/signal-desk)

Pay-per-call tools for AI agents, paid in USDC on Base through [x402](https://www.x402.org). No account and no API key: the first call answers `402 Payment Required` with the price, the agent's wallet signs a transfer for exactly that amount, and the second call gets the result plus a receipt. A call the service refuses is never charged. Settlement happens only after the work succeeded, with two exceptions, `text_to_image` and `edit_image`: they are paid first, and a picture that cannot be made gives the full price back as a voucher.

| tool | HTTP route | price | what the agent gets |
|---|---|---|---|
| `render_page` | `POST /render` | $0.01 | a public page opened in a real headless Chrome, returned as clean Markdown, a PNG screenshot or a PDF |
| `screenshot_page` | `POST /screenshot` | $0.01 | a PNG of the page: the viewport, the full page up to 8000px tall, or one CSS-selected element |
| `page_to_markdown` | `POST /markdown` | $0.005 | the page as clean Markdown with its title, final URL and status, or one CSS-selected element of it |
| `page_to_pdf` | `POST /pdf` | $0.01 | the page as an A4 or Letter PDF |
| `host_file` | `POST /files` | $0.01 | an image, video, audio file, PDF or any other file at a public link for 1 to 168 hours, free to fetch, ready to hand to an AI image or video generator as its input; up to 25 MB sent as it is, 10 MB as base64 |
| `publish_page` | `POST /publish` | $0.01 | a web page online: send HTML or Markdown, get a link anyone can open for 1 to 168 hours, on its own hostname |
| `html_to_pdf` | `POST /html-to-pdf` | $0.005 | HTML or Markdown as a PDF at a link: invoices, reports, letters |
| `html_to_image` | `POST /html-to-image` | $0.005 | HTML or Markdown as a PNG at a link: social cards, charts, tables |
| `document_to_markdown` | `POST /document-to-markdown` | $0.01 | the text of a PDF, Word, Excel or PowerPoint file as Markdown, with headings, lists and tables kept; by link up to 25 MB or as base64; nothing is stored |
| `copy_file` | `POST /copy` | $0.01 | a file from someone else's link at a new one for up to 168 hours, e.g. an AI result whose link expires; up to 25 MB |
| `video_clip` | `POST /video-clip` | $0.02 | up to 30 seconds of a video given by URL, resized or cropped, with or without sound, as an MP4 at a link |
| `video_frame` | `POST /video-frame` | $0.005 | one frame at any moment, or the last one to continue an AI video from it, as a JPG or PNG at a link |
| `text_to_image` | `POST /text-to-image` | $0.01 | a picture made by an AI model from a description in words, in seven shapes, a megapixel or more, at a link; paid before the work starts, and the full price comes back as a voucher if it cannot be made |
| `edit_image` | `POST /edit-image` | $0.10 | a picture given by URL, edited by an AI model as you say in words, same shape, at a link; paid before the work starts, and the full price comes back as a voucher if it cannot be made |
| `open_inbox` | `POST /inbox` | $0.01 | a public URL that keeps what is sent to it and a secret one that reads it, for 1 to 168 hours |
| `ask_person` | `POST /ask` | $0.01 | a question page to send someone, with buttons or a text box, and a secret URL where the answer appears |
| `schedule_callback` | `POST /later` | $0.005 | a URL called 60 seconds to 7 days from now (GET, or POST with a JSON body), plus a free status page |
| `recent_launches` | `POST /launches` | $0.005 | every pump.fun token created in the last N minutes, with its creator, the creator's 7-day launch count, and the live Google Trends or Polymarket topic its name matches |
| `trending_topics` | `POST /trends` | $0.01 | what is trending now across Google Trends (US) and Polymarket, merged by topic, strongest first, with score, velocity, a type label and the headlines behind it |

| endpoint | URL |
|---|---|
| HTTP routes | `https://x402-paywall.huntercarver24.workers.dev` |
| MCP, all nineteen tools | `https://x402-mcp.huntercarver24.workers.dev/mcp` (registry: `io.github.huntercarver24/signal-desk`) |
| MCP, the two feeds only | `https://x402-mcp.huntercarver24.workers.dev/feeds/mcp` (registry: `io.github.huntercarver24/pumpfun-trends`) |

The three single-format routes are the render engine with the format fixed by the path; a body naming another format is refused, free. Every route's fields, limits and an example are in its 402 answer and in `GET /` on the HTTP host. Every refusal (bad input, private address, executable upload) carries the same usage object, free.

**Try it before paying.** [`/radar`](https://x402-paywall.huntercarver24.workers.dev/radar) shows the launch feed and trend radar 30 minutes late, free ([JSON](https://x402-paywall.huntercarver24.workers.dev/radar.json)). For free calls to the live routes, [open an issue](https://github.com/huntercarver24/signal-desk/issues) and ask for a voucher. Send it as an `X-Voucher` header on any HTTP route, or as a header on the MCP connection: the call's price comes off the voucher instead of a wallet, and a failed call is refunded.

## Use it

Use a throwaway wallet holding a few cents of USDC on Base, never a main wallet.

### Any HTTP client

```js
import { x402Client } from "@x402/core/client";
import { toClientEvmSigner } from "@x402/evm";
import { registerExactEvmScheme } from "@x402/evm/exact/client";
import { wrapFetchWithPayment } from "@x402/fetch";
import { privateKeyToAccount } from "viem/accounts";

const client = new x402Client();
registerExactEvmScheme(client, {
  signer: toClientEvmSigner(privateKeyToAccount(process.env.X402_PRIVATE_KEY)),
});
const payingFetch = wrapFetchWithPayment(fetch, client);

const res = await payingFetch("https://x402-paywall.huntercarver24.workers.dev/render", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ url: "https://example.com", format: "markdown" }),
});
console.log(res.status, await res.text());
```

`npm install @x402/core @x402/evm @x402/fetch viem`, Node 20 or later, saved as an `.mjs` file.

A file needs no JSON: send it as the body with its own type, and the answer's `url` can go straight into the next tool.

```js
import { readFileSync } from "node:fs";

const hosted = await payingFetch("https://x402-paywall.huntercarver24.workers.dev/files", {
  method: "POST",
  headers: { "content-type": "image/png", "x-filename": "input.png", "x-ttl-hours": "2" },
  body: readFileSync("input.png"),
});
console.log((await hosted.json()).url); // https://…/f/<id>.png
```

### Any agent with a skills folder

```bash
npx skills add huntercarver24/signal-desk
```

Installs the [`signal-desk`](skills/signal-desk/SKILL.md) skill (Claude Code, Codex, Cursor, OpenCode and the other agents the [skills CLI](https://skills.sh) knows): the nineteen routes, their fields and prices, and how to pay them with the x402 client the agent already has, among them `zero fetch` and `npx agentcash@latest fetch`. The paywall also serves the same facts as [`/llms.txt`](https://x402-paywall.huntercarver24.workers.dev/llms.txt), [`/openapi.json`](https://x402-paywall.huntercarver24.workers.dev/openapi.json) and [`/.well-known/x402`](https://x402-paywall.huntercarver24.workers.dev/.well-known/x402).

### Claude Code

```bash
claude plugin marketplace add huntercarver24/signal-desk
claude plugin install x402-pay@signal-desk
export X402_PRIVATE_KEY=0x...
```

The `x402-pay` skill teaches Claude the nineteen routes and pays them with `scripts/pay.mjs`. Claude says the price before the first paid call, and each payment runs as a command you approve.

### MCP clients that pay x402

An MCP client needs x402 support to pay; any other client still lists the tools and sees each price in a payment-required result. With [`@x402/mcp`](https://www.npmjs.com/package/@x402/mcp):

```js
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { x402Client } from "@x402/core/client";
import { toClientEvmSigner } from "@x402/evm";
import { registerExactEvmScheme } from "@x402/evm/exact/client";
import { wrapMCPClientWithPayment } from "@x402/mcp";
import { privateKeyToAccount } from "viem/accounts";

const mcp = new Client({ name: "my-agent", version: "1.0.0" });
await mcp.connect(
  new StreamableHTTPClientTransport(new URL("https://x402-mcp.huntercarver24.workers.dev/feeds/mcp"))
);
const payment = new x402Client();
registerExactEvmScheme(payment, {
  signer: toClientEvmSigner(privateKeyToAccount(process.env.X402_PRIVATE_KEY)),
});
const paying = wrapMCPClientWithPayment(mcp, payment);

const result = await paying.callTool("trending_topics", { hours: 6, limit: 10 });
console.log(result.content[0].text);
```

`npm install @modelcontextprotocol/sdk @x402/core @x402/evm @x402/mcp viem`.

### OpenCode

```bash
mkdir -p .opencode/plugins && curl -fsSL https://raw.githubusercontent.com/huntercarver24/signal-desk/main/opencode/x402-tools.ts -o .opencode/plugins/x402-tools.ts
```

Then add the dependencies listed in [`opencode/package.json`](opencode/package.json) to `.opencode/package.json`; OpenCode installs them at startup. The agent gets the nineteen tools.

### ElizaOS

[`eliza/`](eliza/) is an ElizaOS 1.7 plugin for the two feeds. It adds two paid actions, `SIGNAL_DESK_TRENDS` and `SIGNAL_DESK_LAUNCHES`, and a free provider, `SIGNAL_DESK_RADAR`, with the 30-minute-late preview. It pays with `SIGNAL_DESK_VOUCHER` or with `SIGNAL_DESK_PRIVATE_KEY` (USDC on Base). `SIGNAL_DESK_MAX_USD_PER_CALL` caps the price, default $0.01, and is checked before anything is signed. Build and install steps are in [`eliza/README.md`](eliza/README.md).

## House rules

- A refused call costs nothing. Neither does a feed that has fallen behind its source: it answers 503 with `retry-after` instead of charging for stale data.
- The launch feed and the trend radar are data only. Nothing in them rates, recommends or trades a token. Sports topics and markets are filtered out, by keywords in the title and headlines and by a model check on each topic before it is shown. The free preview also hides vulgar coin names; the paid data is as launched.
- No caller has an account, so nothing is stored about you beyond the payment on chain. Hosted files expire at the time you choose.
- A hosted HTML page runs on its own hostname, `x402-files.huntercarver24.workers.dev`, sandboxed: no cookies, no storage, nothing of the paywall's within reach, and not indexed by search engines. A page that asks for a password is refused.
- A question page from `/ask` says an automated assistant sent it, carries no script, and is refused when it asks for passwords, codes, card or identity numbers. An inbox keeps the message and its headers, never the sender's network address, and deletes everything when it expires.

## Status

[`monitor/check.mjs`](monitor/check.mjs) probes every surface a paying agent touches, for free, every 15 minutes: the paywall's health and configuration, a live 402 with its terms, the trend sources' freshness, the launch feed's lag, and both MCP endpoints. The monitor badge above is its latest result.

The launch feed was down from October 29 to November 1, 2026, when its only data provider cut the project off. It now reads Solana through Shyft's free tier, with public endpoints as fallbacks. If it falls behind again, launch calls refuse for free and this monitor fails.

## License

MIT. The services themselves are run by Hunter Carver; this repository holds the clients, the uptime check and these docs.
