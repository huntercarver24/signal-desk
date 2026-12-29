---
name: x402-pay
description: Pay for and use the Signal Desk agent tools over x402 (render a web page to markdown/PNG/PDF, or one format by path: screenshot, markdown, PDF; host a file at a public URL, publish a web page, make a PDF or image from HTML or Markdown, read a PDF, Word, Excel or PowerPoint file as Markdown, copy a file to a new link, cut a clip or take a frame from a video, make a picture from words or edit one, ask a person a question, receive webhooks, schedule a delayed HTTP callback, list the latest pump.fun token launches with the off-chain trend each matches, list what is trending across Google Trends and Polymarket). Use when the user asks to render or screenshot a page, generate an image, publish a file at a URL, get a URL called later, see new pump.fun launches or current trends, or when a tool answers "402 Payment Required".
---

# x402-pay: paid agent tools, most two cents or less a call

Seventeen actions and two feeds live behind an x402 paywall at `https://x402-paywall.huntercarver24.workers.dev`
(the same nineteen are MCP tools at `https://x402-mcp.huntercarver24.workers.dev/mcp`):

| action | route | price | what you get |
|---|---|---|---|
| render a public page | `POST /render` | $0.01 | clean markdown, a PNG screenshot or a PDF, from a real headless browser |
| screenshot a public page | `POST /screenshot` | $0.01 | a PNG of the viewport, the full page or one CSS-selected element |
| scrape a public page to Markdown | `POST /markdown` | $0.005 | the page, or one element of it, as clean Markdown with title, final URL and status |
| render a public page to PDF | `POST /pdf` | $0.01 | an A4 or Letter PDF of the page |
| host a file (up to 25 MB) | `POST /files` | $0.01 | a public URL, 1 to 168 hours, free to fetch, ready to be the input of an AI image or video tool |
| publish a web page | `POST /publish` | $0.01 | a link anyone can open for 1 to 168 hours, on its own hostname |
| make a PDF | `POST /html-to-pdf` | $0.005 | HTML or Markdown as a PDF at a link: invoices, reports, letters |
| make an image | `POST /html-to-image` | $0.005 | HTML or Markdown as a PNG at a link: social cards, charts, tables |
| read a document | `POST /document-to-markdown` | $0.01 | the text of a PDF, Word, Excel or PowerPoint file as Markdown, tables kept; nothing is stored |
| keep a copy of a file | `POST /copy` | $0.01 | a file from someone else's link at a new one for up to 168 hours, e.g. an AI result whose link expires; up to 25 MB |
| cut a clip from a video | `POST /video-clip` | $0.02 | up to 30 seconds of a video given by URL, resized or cropped, with or without sound, as an MP4 at a link |
| take a picture from a video | `POST /video-frame` | $0.005 | one frame at any moment, or the last one to continue an AI video from it, as a JPG or PNG at a link |
| make a picture from words | `POST /text-to-image` | $0.01 | a picture made by an AI model from a description, in seven shapes, a megapixel or more, as a JPEG at a link; paid before the work starts |
| edit a picture with words | `POST /edit-image` | $0.10 | a PNG, JPEG or WebP given by URL, edited by an AI model as you say, same shape, as a JPEG at a link; paid before the work starts |
| receive webhooks without a server | `POST /inbox` | $0.01 | a public URL that keeps what is sent to it and a secret one that reads it, for 1 to 168 hours |
| ask a person | `POST /ask` | $0.01 | a question page to send someone, with buttons or a text box, and a secret URL where the answer appears |
| call a URL later (60 s to 7 d) | `POST /later` | $0.005 | a job id and a free status URL; GET or POST with a JSON body |
| latest pump.fun launches | `POST /launches` | $0.005 | every token created on pump.fun in the last N minutes (about a minute behind the chain): mint, name, symbol, creator, the creator's 7-day launch count, and the live Google Trends / Polymarket topic the name matches, if any |
| what is trending now | `POST /trends` | $0.01 | topics trending across Google Trends (US) and Polymarket, merged, strongest first, with score, velocity, type label, headlines and how many launches match each |

Payment is USDC on Base, signed per call by the wallet in `X402_PRIVATE_KEY`; a refused
request (bad input, private address, executable upload) is never charged.

## Setup (once)

Installing the plugin installs the script's dependencies (Claude Code runs the lockfile at the plugin root). Then export the paying wallet's private key, a throwaway holding cents, never a main wallet:

```bash
export X402_PRIVATE_KEY=0x...
```

## Use

Run `${CLAUDE_SKILL_DIR}/scripts/pay.mjs` with the route and a JSON body. It does the 402 round trip itself
(`@x402/fetch`), prints the JSON answer and the settlement receipt, and saves binary
results next to the current directory.

```bash
node ${CLAUDE_SKILL_DIR}/scripts/pay.mjs /render '{"url":"https://example.com","format":"markdown"}'
```

```bash
node ${CLAUDE_SKILL_DIR}/scripts/pay.mjs /render '{"url":"https://example.com","format":"screenshot","fullPage":true,"encoding":"base64"}'
```

```bash
node ${CLAUDE_SKILL_DIR}/scripts/pay.mjs /screenshot '{"url":"https://example.com","fullPage":true,"encoding":"base64"}'
```

```bash
node ${CLAUDE_SKILL_DIR}/scripts/pay.mjs /markdown '{"url":"https://example.com"}'
```

```bash
node ${CLAUDE_SKILL_DIR}/scripts/pay.mjs /pdf '{"url":"https://example.com","pdfFormat":"A4","encoding":"base64"}'
```

```bash
node ${CLAUDE_SKILL_DIR}/scripts/pay.mjs /files --file ./input.png 2
```

```bash
node ${CLAUDE_SKILL_DIR}/scripts/pay.mjs /publish --file ./report.html
```

```bash
node ${CLAUDE_SKILL_DIR}/scripts/pay.mjs /later '{"url":"https://httpbin.org/post","body":{"event":"wake"},"delaySeconds":3600}'
```

```bash
node ${CLAUDE_SKILL_DIR}/scripts/pay.mjs /launches '{"minutes":10,"trendOnly":true}'
```

```bash
node ${CLAUDE_SKILL_DIR}/scripts/pay.mjs /trends '{"hours":6,"limit":25}'
```

Field reference (every 4xx answer also carries a `usage` object):

- `/render`: `url` (required), `format` markdown|screenshot|pdf, `selector`, `fullPage`, `width`, `height` (320–1920), `waitUntil`, `waitForSelector`, `timeoutMs` (1000–25000), `pdfFormat` A4|Letter, `encoding` binary|base64 (use base64 so the script can save the bytes).
- `/screenshot`, `/markdown`, `/pdf`: the `/render` fields without `format` (the path fixes it; a body naming another format is refused, free), same answers. `/screenshot`: `url`, `selector`, `fullPage`, `width`, `height`, `waitUntil`, `waitForSelector`, `timeoutMs`, `encoding`. `/markdown`: the same minus `fullPage` and `encoding`. `/pdf`: `url`, `pdfFormat`, `width`, `height`, `waitUntil`, `waitForSelector`, `timeoutMs`, `encoding`.
- `/files`: send the file itself as the body with its type in `Content-Type` (up to 25 MB; optional headers `X-Filename`, `X-TTL-Hours`), or JSON with `data` (base64, up to 10 MB), `contentType`, `filename`, `ttlHours` (1 to 168, default 24). A `.json` file goes the JSON way. Executables are refused. The answer's `url` ends in the type's extension, is free to fetch, answers byte ranges and is readable everywhere within about a minute, so it can be the input of an AI image, video or audio tool. HTML, SVG and XML open as a page on their own hostname (`x402-files.huntercarver24.workers.dev/<id>`, sandboxed, no cookies). `--file <path> [ttlHours]` sends a file from disk with its type and name.
- `/publish`: `html` or `markdown` (one of them, up to 10 MB), `ttlHours` (1 to 168, default 24), `filename`; or the page as the body with `Content-Type: text/html`. The answer's `url` is the page, open to anyone until it expires. `--file <page.html> [ttlHours]` works here too. No markup, or a page that asks for a password, is refused, free.
- `/html-to-pdf`: `html` or `markdown` (one of them, up to 2 MB), `pdfFormat` A4|Letter, `landscape`, `ttlHours`, `filename`.
- `/html-to-image`: `html` or `markdown`, `width` (320 to 1920, default 1200), `height` (e.g. 630 for a social card; as tall as the page without it), `ttlHours`, `filename`.
- `/document-to-markdown`: `url` (public link, up to 25 MB) or `data` (the file as base64, up to 10 MB), one of them; `maxChars` 1000-400000 (default 400000; longer text is cut and `truncated` is true). Reads PDF, docx, xlsx, xls, csv, pptx, odt, ods, odp. Scans and photos of pages have no text to read and are refused, free. Nothing is stored.
- `/copy`: `url` (required, up to 25 MB), `ttlHours`, `filename`.
- `/video-clip`: `url` (required: MP4, H.264, up to 50 MB and 10 minutes), `start` (seconds), `duration` (1 to 30, default 10), `sound`, `width`, `height` (10 to 2000), `fit` contain|cover|scale-down, `ttlHours`, `filename`.
- `/video-frame`: `url` (required, as above), `at` (seconds, or `"last"`), `imageFormat` jpg|png, `width`, `height`, `fit`, `ttlHours`, `filename`.
- `/text-to-image`: `prompt` (required, what the picture should show and in what style, up to 2000 characters), `aspectRatio` 1:1|16:9|9:16|4:3|3:4|3:2|2:3 (default 1:1), `acceptRules` (required, `true`: the rules at `/ai-rules` are accepted; ask the user, never decide it for them), `ttlHours`, `filename`. Usually ready within the call; if `status` is `"making"`, read the free `statusUrl` (`?wait=25`), never pay again. A few large words in the picture usually hold, small print does not: for exact text use `/html-to-image`. The same is refused as for `/edit-image`, and a paid picture that cannot be made comes back as the same voucher.
- `/edit-image`: `url` (required: PNG, JPEG or WebP, up to 5 MB and 16 megapixels, one side at most 7 times the other), `prompt` (required, what to change, up to 1000 characters), `acceptRules` (required, `true`: the user has the right to use the picture, every real person in it is an adult who agreed, and the rules at `/ai-rules` are accepted; ask the user, never decide it for them), `ttlHours`, `filename`. Usually ready within the call; if `status` is `"making"`, read the free `statusUrl` (`?wait=25`), never pay again. The whole picture is redrawn: faces and large words hold, small print and small details may change. People under 18, nudity, famous people and fakes are refused, free. If a paid edit cannot be made, the answer has `refund.voucher`, worth the full price on any route as an `X-Voucher` header.
- `/inbox`: `ttlHours`. The answer's `sendUrl` takes POST or PUT from anyone, any type, up to 64 KB, 100 messages. `readUrl` is secret: GET answers `{count, messages[]}`, each with `n`, `body`, `headers` and `data` (JSON or form fields, parsed); `?after=<n>` for newer ones, `?wait=20` holds the call until one arrives. Both are free.
- `/ask`: `question` (required), `details`, `choices` (2 to 8 buttons; without them the person writes the answer), `ttlHours`. Send the person `url`, read `readUrl` as above: `messages[].data.answer` and `.comment`. A question about passwords, codes or card numbers is refused.
- Every link these make works as the `url` of the next one: host a video, take its last frame, copy the result.
- `/later`: `url` (required), `body` (any JSON; present = POST), `headers` (up to 16), and `delaySeconds` (60–604800) or `at` (ISO time with timezone), not both.
- `/launches`: `minutes` (1–1440, default 10), `limit` (1–200, default 50), `trendOnly` (true = only launches matched to a live trend), `creator` (base58 wallet). Every field is optional; `{}` is a valid body. The answer is launch data only: nothing in it rates, recommends or trades a coin.
- `/trends`: `hours` (1–48, default 6), `limit` (1–100, default 25), `source` google_trends|polymarket, `minScore`. All optional. Sources are polled every five minutes; sports markets and matchups are left out.

## Rules

- Tell the user the price before the first paid call in a session; each call is one payment, and the user approves each run of the script.
- Never put a real person's private key into a command line that gets logged; read it from the environment.
- A failed call costs nothing, except `/text-to-image` and `/edit-image`, which are paid first and give the price back as a voucher: the receipt line says so when no settlement happened. A feed that has fallen behind its source answers 503 with retry-after, also free.
- Check the free status URL of a callback with plain `curl`, no payment needed.
