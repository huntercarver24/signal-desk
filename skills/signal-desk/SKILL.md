---
name: signal-desk
description: |
  Nineteen pay-per-call tasks for agents over x402 (USDC on Base, no account, $0.005 to $0.02 a call, AI picture editing $0.10): publish a web page; make a picture from words, or edit one; HTML or Markdown to PDF or image; PDF, Word, Excel or PowerPoint to Markdown text; host a file or keep a copy of one; cut a clip or take a frame from a video; ask a person a question and read the answer; receive webhooks without a server; call a URL later; web page to Markdown, PNG or PDF; what is trending; new pump.fun launches.

  USE FOR:
  - A link to share: a page, a PDF, an image, a file
  - A picture that does not exist yet: a photo, an illustration, a background
  - The text of a PDF, Word, Excel or PowerPoint file
  - The input URL of an AI image or video tool, or a clip or the last frame of its result
  - An answer or approval from a human
  - Webhooks and callbacks when you have no server

  TRIGGERS:
  - "publish this", "make a PDF", "make a social card", "public URL for this file"
  - "read this PDF", "extract the text of this document", "what is in this spreadsheet"
  - "generate an image", "draw me", "a picture of"
  - "change the background", "edit this photo", "make it snow in this picture"
  - "trim this video", "last frame", "save this before it expires"
  - "ask them to approve", "wait for the webhook", "screenshot this", "what's trending"

  Pay with any x402 client (`zero fetch`, `agentcash fetch`, pay.mjs); a refused call is never charged, and a paid picture that fails comes back as a voucher.
metadata:
  version: 1
---

# Signal Desk: nineteen paid tasks, most two cents or less a call

Seventeen actions and two feeds behind an x402 paywall at `https://x402-paywall.huntercarver24.workers.dev`.
Every paid route is a `POST` with a JSON body; `/files` also takes the file itself. The same nineteen are MCP tools at
`https://x402-mcp.huntercarver24.workers.dev/mcp`; the full machine-readable list is at
`/openapi.json`, `/llms.txt` and `/.well-known/x402` on the paywall host.

| what you want | route | price | what you get |
|---|---|---|---|
| render a public page | `POST /render` | $0.01 | clean Markdown, a PNG screenshot or a PDF, from a real headless browser (JavaScript runs, redirects followed) |
| screenshot a public page | `POST /screenshot` | $0.01 | a PNG of the viewport, the full page (up to 8000px tall) or one CSS-selected element, with the page title, final URL and status |
| scrape a public page to Markdown | `POST /markdown` | $0.005 | the page, or one CSS-selected element of it, as clean Markdown with its title, final URL and status |
| render a public page to PDF | `POST /pdf` | $0.01 | an A4 or Letter PDF of the page |
| host a file (up to 25 MB) | `POST /files` | $0.01 | a public URL for 1 to 168 hours, free to fetch, ready to be the input of an AI image or video tool |
| publish a web page | `POST /publish` | $0.01 | a link anyone can open for 1 to 168 hours, on its own hostname, sandboxed |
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
| call a URL later (60 s to 7 d) | `POST /later` | $0.005 | a job id and a free status URL; the host GETs or POSTs your URL at the time you gave |
| latest pump.fun launches | `POST /launches` | $0.005 | every token created on pump.fun in the last N minutes (about a minute behind the chain), with the creator wallet, its 7-day launch count, and the Google Trends / Polymarket topic the name matches, if any |
| what is trending now | `POST /trends` | $0.01 | topics trending across Google Trends (US) and Polymarket, merged, strongest first, with score, velocity, type label, headlines and matching launch counts |

The three single-format routes are `/render` with the format fixed by the path; a body naming another
format is refused, free.

Tell the user the price before the first paid call in a session. Each call is one payment.
A refused request (400, with a `usage` object) or a feed that is behind its source (503, with
`retry-after`) is never charged.

## Pay

The first call without payment answers `402` with x402 v2 terms in the `PAYMENT-REQUIRED`
header; an x402 client signs a USDC transfer for exactly those terms and retries with
`PAYMENT-SIGNATURE`. Use whichever client you already have:

**Zero** (the wallet on your Zero account pays):

```bash
zero fetch https://x402-paywall.huntercarver24.workers.dev/trends -d '{"hours":6,"limit":25}' --max-pay 0.02
```

A file goes as it is, and the `url` that comes back goes into the next tool:

```bash
zero fetch https://x402-paywall.huntercarver24.workers.dev/files -d @input.png -H 'content-type:image/png' --max-pay 0.02
```

`zero search "what is trending right now"` or `zero search "host a file and get a public URL"`
finds these routes with an attribution token; pass it as `--capability` so the run is recorded.

**agentcash**:

```bash
npx agentcash@latest fetch https://x402-paywall.huntercarver24.workers.dev/trends -m POST -b '{"hours":6,"limit":25}'
```

**Your own wallet** (any x402 client, for example `@x402/fetch`): the `x402-pay` plugin in this
repository ships `scripts/pay.mjs`, which does the round trip with the key in `X402_PRIVATE_KEY`,
a throwaway wallet holding cents, never a main wallet:

```bash
node plugins/x402-pay/skills/x402-pay/scripts/pay.mjs /render '{"url":"https://example.com","format":"markdown"}'
```

Seeing the price costs nothing: a plain `curl -i -X POST .../trends -H 'content-type: application/json' -d '{}'`
answers 402 with the terms and a readable JSON body.

## Routes

Every answer carries the settlement receipt in `PAYMENT-RESPONSE`; every 4xx answer carries a
`usage` object that says what was wrong.

- `/render`: `url` (required), `format` markdown|screenshot|pdf, `selector`, `fullPage`, `width`, `height` (320 to 1920), `waitUntil`, `waitForSelector`, `timeoutMs` (1000 to 25000), `pdfFormat` A4|Letter, `encoding` binary|base64. Private addresses are refused.
- `/screenshot`, `/markdown`, `/pdf`: the `/render` fields without `format` (the path fixes it; a body naming another format is refused, free), same answers as `/render`. `/screenshot`: `url`, `selector`, `fullPage`, `width`, `height`, `waitUntil`, `waitForSelector`, `timeoutMs`, `encoding`. `/markdown`: the same minus `fullPage` and `encoding`. `/pdf`: `url`, `pdfFormat`, `width`, `height`, `waitUntil`, `waitForSelector`, `timeoutMs`, `encoding`.
- `/files`: send the file itself as the body with its type in `Content-Type` (up to 25 MB; optional headers `X-Filename`, `X-TTL-Hours`), or JSON with `data` (base64, up to 10 MB), `contentType`, `filename`, `ttlHours` (1 to 168, default 24). A `.json` file goes the JSON way. Executables are refused. The answer's `url` ends in the type's extension, is free to fetch, answers byte ranges and is readable everywhere within about a minute, so it can be the input of an AI image, video or audio tool. HTML, SVG and XML open as a page on their own hostname (`x402-files.huntercarver24.workers.dev/<id>`, sandboxed, no cookies).
- `/publish`: `html` or `markdown` (one of them, up to 10 MB), `ttlHours` (1 to 168, default 24), `filename`; or the page as the body with `Content-Type: text/html`. The answer's `url` is the page, open to anyone until it expires. No markup, or a page that asks for a password, is refused, free.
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
- `/later`: `url` (required, public), `body` (any JSON; present = POST, absent = GET), `headers` (up to 16), and `delaySeconds` (60 to 604800) or `at` (ISO time with timezone), not both. One retry, 10-second timeout. `GET /later/<id>` is free and reports whether it fired and what the callee answered.
- `/launches`: `minutes` (1 to 1440, default 10), `limit` (1 to 200, default 50), `trendOnly` (true = only launches matched to a live trend), `creator` (base58 wallet). All optional; `{}` is a valid body. Launch data only: nothing in it rates, recommends or trades a coin.
- `/trends`: `hours` (1 to 48, default 6), `limit` (1 to 100, default 25), `source` google_trends|polymarket, `minScore`. All optional. Sources are polled every five minutes; sports markets and matchups are left out.

Free: `GET /radar.json` previews both feeds 30 minutes late, no payment.

## Rules

- Say the price before the first paid call; each call is one payment the user has agreed to.
- Never put a private key into a command line that gets logged; clients read it from the environment or their own profile.
- A failed call costs nothing, except `/text-to-image` and `/edit-image`, which are paid first and give the price back as a voucher. If the receipt line says no settlement happened, nothing was charged.
- Check a callback's free status URL and a file's download URL with plain `curl`, no payment needed.
