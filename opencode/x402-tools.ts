/**
 * OpenCode plugin: the Signal Desk actions and feeds as agent tools, paid per call
 * with x402 (USDC on Base) from the wallet in X402_PRIVATE_KEY.
 *
 * Install (project), from https://github.com/huntercarver24/signal-desk:
 *   mkdir -p .opencode/plugins && curl -fsSL \
 *     https://raw.githubusercontent.com/huntercarver24/signal-desk/main/opencode/x402-tools.ts \
 *     -o .opencode/plugins/x402-tools.ts
 * and add the dependencies in opencode/package.json to .opencode/package.json
 * (OpenCode runs `bun install` at startup). Global: ~/.config/opencode/plugins/
 * and ~/.config/opencode/package.json.
 * Then: export X402_PRIVATE_KEY=0x... (a throwaway wallet holding cents).
 *
 * Prices: render_page $0.01, screenshot_page $0.01, page_to_markdown $0.005,
 * page_to_pdf $0.01, host_file $0.01, publish_page $0.01, html_to_pdf $0.005,
 * html_to_image $0.005, document_to_markdown $0.01, copy_file $0.01, video_clip
 * $0.02, video_frame $0.005, text_to_image $0.01, edit_image $0.10, open_inbox
 * $0.01, ask_person $0.01, schedule_callback $0.005, recent_launches $0.005,
 * trending_topics $0.01. A call the service refuses is not charged; text_to_image
 * and edit_image are paid first and give the price back as a voucher if the
 * picture cannot be made.
 */
import { readFileSync } from "node:fs";
import { basename, extname } from "node:path";
import { tool, type Plugin } from "@opencode-ai/plugin";
import { x402Client } from "@x402/core/client";
import { decodePaymentResponseHeader, wrapFetchWithPayment } from "@x402/fetch";
import { toClientEvmSigner } from "@x402/evm";
import { registerExactEvmScheme } from "@x402/evm/exact/client";
import { privateKeyToAccount } from "viem/accounts";

const BASE_URL =
  process.env.X402_BASE_URL ??
  "https://x402-paywall.huntercarver24.workers.dev";

function payingFetch(): typeof fetch {
  const key = process.env.X402_PRIVATE_KEY as `0x${string}` | undefined;
  if (!key) {
    throw new Error(
      "X402_PRIVATE_KEY is not set (the paying wallet's private key)",
    );
  }
  const client = new x402Client();
  registerExactEvmScheme(client, {
    signer: toClientEvmSigner(privateKeyToAccount(key)),
  });
  return wrapFetchWithPayment(fetch, client);
}

/** `body` as JSON, or a file as it is with its own headers. */
async function pay(
  route: string,
  body: Record<string, unknown> | Buffer,
  fileHeaders: Record<string, string> = {},
): Promise<string> {
  const isFile = Buffer.isBuffer(body);
  const res = await payingFetch()(`${BASE_URL}${route}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      ...fileHeaders,
    },
    body: isFile ? new Uint8Array(body) : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) {
    return `${res.status} (not charged): ${text.slice(0, 2000)}`;
  }
  const receipt = res.headers.get("payment-response");
  const settled = receipt ? decodePaymentResponseHeader(receipt) : null;
  return `${text}\n\nsettled: ${settled ? `${settled.transaction} on ${settled.network}` : "no (nothing charged)"}`;
}

const ttlHours = tool.schema.number().int().min(1).max(168).optional();
const source = {
  html: tool.schema.string().optional().describe("HTML; or send markdown"),
  markdown: tool.schema.string().optional().describe("Markdown; or send html"),
};
const picture = {
  width: tool.schema.number().int().min(10).max(2000).optional(),
  height: tool.schema.number().int().min(10).max(2000).optional(),
  fit: tool.schema.enum(["contain", "cover", "scale-down"]).optional(),
};

export const X402ToolsPlugin: Plugin = async () => ({
  tool: {
    render_page: tool({
      description:
        "Render a public web page in a real headless browser and return clean markdown (or a base64 PNG/PDF). Costs $0.01 in USDC per call via x402; a failed render is free.",
      args: {
        url: tool.schema.string().describe("Public http(s) page"),
        format: tool.schema.enum(["markdown", "screenshot", "pdf"]).optional(),
        selector: tool.schema
          .string()
          .optional()
          .describe("CSS selector to limit the capture"),
        fullPage: tool.schema.boolean().optional(),
      },
      async execute(args) {
        const body: Record<string, unknown> = { ...args };
        if (args.format && args.format !== "markdown") {
          body.encoding = "base64";
        }
        return pay("/render", body);
      },
    }),
    screenshot_page: tool({
      description:
        "Screenshot a public web page as PNG in a real headless browser: the viewport, the full page (up to 8000px tall) or one CSS-selected element, as base64 in a JSON envelope with the page title and final URL. Costs $0.01 in USDC per call via x402; a failed capture is free.",
      args: {
        url: tool.schema.string().describe("Public http(s) page"),
        selector: tool.schema
          .string()
          .optional()
          .describe("CSS selector to capture only that element"),
        fullPage: tool.schema.boolean().optional(),
        width: tool.schema.number().int().min(320).max(1920).optional(),
        height: tool.schema.number().int().min(320).max(1920).optional(),
      },
      async execute(args) {
        return pay("/screenshot", { ...args, encoding: "base64" });
      },
    }),
    page_to_markdown: tool({
      description:
        "Scrape a public web page to clean Markdown in a real headless browser (JavaScript runs, redirects followed): the whole page or one CSS-selected element, with its title, final URL and status. Costs $0.005 in USDC per call via x402; a failed scrape is free.",
      args: {
        url: tool.schema.string().describe("Public http(s) page"),
        selector: tool.schema
          .string()
          .optional()
          .describe("CSS selector to convert only that element"),
      },
      async execute(args) {
        return pay("/markdown", { ...args });
      },
    }),
    page_to_pdf: tool({
      description:
        "Render a public web page to an A4 or Letter PDF in a real headless browser, as base64 in a JSON envelope with the page title and final URL. Costs $0.01 in USDC per call via x402; a failed render is free.",
      args: {
        url: tool.schema.string().describe("Public http(s) page"),
        pdfFormat: tool.schema
          .enum(["A4", "Letter"])
          .optional()
          .describe("Paper size, default A4"),
      },
      async execute(args) {
        return pay("/pdf", { ...args, encoding: "base64" });
      },
    }),
    host_file: tool({
      description:
        "Host a local file (up to 25 MB) at a public URL for 1 to 168 hours, free to fetch: an image, video, audio file, PDF or any other file, e.g. as the input URL of an AI image or video generator. Costs $0.01 in USDC per call via x402. Executables are refused (free).",
      args: {
        path: tool.schema.string().describe("Local file to upload"),
        contentType: tool.schema
          .string()
          .optional()
          .describe("MIME type; guessed from the extension when absent"),
        ttlHours: tool.schema.number().int().min(1).max(168).optional(),
      },
      async execute(args) {
        const types: Record<string, string> = {
          ".png": "image/png",
          ".jpg": "image/jpeg",
          ".jpeg": "image/jpeg",
          ".gif": "image/gif",
          ".webp": "image/webp",
          ".pdf": "application/pdf",
          ".txt": "text/plain",
          ".md": "text/markdown",
          ".json": "application/json",
          ".csv": "text/csv",
          ".html": "text/html",
          ".mp4": "video/mp4",
          ".mov": "video/quicktime",
          ".webm": "video/webm",
          ".mp3": "audio/mpeg",
          ".wav": "audio/wav",
        };
        const bytes = readFileSync(args.path);
        const filename = basename(args.path);
        const contentType =
          args.contentType ??
          types[extname(args.path).toLowerCase()] ??
          "application/octet-stream";
        // A JSON body is read as the upload form, so a JSON file goes inside one.
        if (contentType.startsWith("application/json")) {
          return pay("/files", {
            data: bytes.toString("base64"),
            contentType,
            filename,
            ...(args.ttlHours ? { ttlHours: args.ttlHours } : {}),
          });
        }
        return pay("/files", bytes, {
          "Content-Type": contentType,
          "X-Filename": encodeURIComponent(filename),
          ...(args.ttlHours ? { "X-TTL-Hours": String(args.ttlHours) } : {}),
        });
      },
    }),
    publish_page: tool({
      description:
        "Publish a web page from HTML or Markdown and get a link to share: a public web page on its own hostname, free for anyone to open for 1 to 168 hours. For reports, dashboards, charts and prototypes. Costs $0.01 in USDC per call via x402; a page that asks for a password is refused (free).",
      args: {
        html: tool.schema
          .string()
          .optional()
          .describe("The page's HTML, CSS and scripts inside it"),
        markdown: tool.schema
          .string()
          .optional()
          .describe("The page as Markdown instead"),
        ttlHours: tool.schema.number().int().min(1).max(168).optional(),
      },
      async execute(args) {
        return pay("/publish", { ...args });
      },
    }),
    html_to_pdf: tool({
      description:
        "Turn HTML or Markdown into a PDF at a public link: invoices, reports, letters. Costs $0.005 in USDC per call via x402; a failed render is free.",
      args: {
        ...source,
        pdfFormat: tool.schema.enum(["A4", "Letter"]).optional(),
        landscape: tool.schema.boolean().optional(),
        filename: tool.schema.string().optional(),
        ttlHours,
      },
      execute: (args) => pay("/html-to-pdf", { ...args }),
    }),
    html_to_image: tool({
      description:
        "Turn HTML or Markdown into a PNG at a public link: social cards, charts, tables. Costs $0.005 in USDC per call via x402; a failed render is free.",
      args: {
        ...source,
        width: tool.schema.number().int().min(320).max(1920).optional(),
        height: tool.schema.number().int().min(320).max(1920).optional(),
        filename: tool.schema.string().optional(),
        ttlHours,
      },
      execute: (args) => pay("/html-to-image", { ...args }),
    }),
    document_to_markdown: tool({
      description:
        "Read a PDF, Word (docx), Excel (xlsx, xls, csv), PowerPoint (pptx) or OpenDocument file as Markdown text, with headings, lists and tables kept. Nothing is stored. Scans and photos of pages have no text to read. Costs $0.01 in USDC per call via x402; a document that cannot be read is free.",
      args: {
        url: tool.schema
          .string()
          .optional()
          .describe("Public http(s) link to the document, up to 25 MB; or send data"),
        data: tool.schema
          .string()
          .optional()
          .describe("The document as base64, up to 10 MB, instead of url"),
        maxChars: tool.schema
          .number()
          .int()
          .min(1000)
          .max(400000)
          .optional()
          .describe("Longer text is cut there, default 400000"),
      },
      execute: (args) => pay("/document-to-markdown", { ...args }),
    }),
    copy_file: tool({
      description:
        "Copy a file from a URL to a new public link for 1 to 168 hours, up to 25 MB, e.g. an AI result before its link expires. Costs $0.01 in USDC per call via x402; a source that does not answer is free.",
      args: {
        url: tool.schema.string().describe("Public http(s) link to the file"),
        filename: tool.schema.string().optional(),
        ttlHours,
      },
      execute: (args) => pay("/copy", { ...args }),
    }),
    video_clip: tool({
      description:
        "Cut up to 30 seconds out of a video given by URL (MP4, up to 50 MB), resized or cropped, as an MP4 at a public link. Costs $0.02 in USDC per call via x402; an unreadable video is free.",
      args: {
        url: tool.schema.string().describe("Public link to the video"),
        start: tool.schema.number().min(0).max(600).optional(),
        duration: tool.schema.number().min(1).max(30).optional(),
        sound: tool.schema.boolean().optional(),
        ...picture,
        ttlHours,
      },
      execute: (args) => pay("/video-clip", { ...args }),
    }),
    video_frame: tool({
      description:
        "Take one frame from a video given by URL as an image at a public link: any moment, or the last one to continue an AI video from it. Costs $0.005 in USDC per call via x402; an unreadable video is free.",
      args: {
        url: tool.schema.string().describe("Public link to the video"),
        at: tool.schema
          .union([
            tool.schema.number().min(0).max(600),
            tool.schema.literal("last"),
          ])
          .optional()
          .describe('Seconds into the video, or "last"'),
        imageFormat: tool.schema.enum(["jpg", "png"]).optional(),
        ...picture,
        ttlHours,
      },
      execute: (args) => pay("/video-frame", { ...args }),
    }),
    text_to_image: tool({
      description:
        "Make a picture from words with an AI model and get it at a public link: a photo, an illustration, a product shot, a slide or page background, in seven shapes, a megapixel or more. A few large words in it usually hold, small print does not; for exact text use html_to_image. Costs $0.01 in USDC per call via x402, paid before the work starts; if it cannot be made, the answer has a voucher for the full price. If status is \"making\", read the free statusUrl instead of paying again.",
      args: {
        prompt: tool.schema
          .string()
          .max(2000)
          .describe("What the picture should show and in what style"),
        aspectRatio: tool.schema
          .enum(["1:1", "16:9", "9:16", "4:3", "3:4", "3:2", "2:3"])
          .optional()
          .describe("Width to height, default 1:1"),
        acceptRules: tool.schema
          .literal(true)
          .describe(
            `The user accepts ${BASE_URL}/ai-rules. Ask the user first.`,
          ),
        filename: tool.schema.string().optional(),
        ttlHours,
      },
      execute: (args) => pay("/text-to-image", { ...args }),
    }),
    edit_image: tool({
      description:
        "Edit a picture given by URL as you say in words, with an AI model, and get the result at a public link, same shape: change the background, season or light, add or remove an object, restyle it. The whole picture is redrawn, so small print and small details may change. Costs $0.10 in USDC per call via x402, paid before the work starts; if it cannot be made, the answer has a voucher for the full price. If status is \"making\", read the free statusUrl instead of paying again.",
      args: {
        url: tool.schema
          .string()
          .describe("Public link to a PNG, JPEG or WebP, up to 5 MB"),
        prompt: tool.schema.string().max(1000).describe("What to change"),
        acceptRules: tool.schema
          .literal(true)
          .describe(
            `The user has the right to use the picture, every real person in it is an adult who agreed, and they accept ${BASE_URL}/ai-rules. Ask the user first.`,
          ),
        filename: tool.schema.string().optional(),
        ttlHours,
      },
      execute: (args) => pay("/edit-image", { ...args }),
    }),
    open_inbox: tool({
      description:
        "Open a public URL that receives webhooks, callbacks and form posts, and a secret URL that reads them (free, ?wait=20 holds until one arrives). Costs $0.01 in USDC via x402.",
      args: { ttlHours },
      execute: (args) => pay("/inbox", { ...args }),
    }),
    ask_person: tool({
      description:
        "Ask a human: makes a question page to send someone, with buttons or a text box, and a secret URL where the answer appears (free to read, ?wait=20 holds until it arrives). Costs $0.01 in USDC per call via x402.",
      args: {
        question: tool.schema.string().max(300),
        details: tool.schema.string().max(4000).optional(),
        choices: tool.schema
          .array(tool.schema.string().max(80))
          .min(2)
          .max(8)
          .optional(),
        ttlHours,
      },
      execute: (args) => pay("/ask", { ...args }),
    }),
    schedule_callback: tool({
      description:
        "Have a public URL called later (60 s to 7 days): GET, or POST with a JSON body. Returns a job id and a free status URL. Costs $0.005 in USDC per call via x402.",
      args: {
        url: tool.schema.string().describe("Public http(s) URL to call"),
        delaySeconds: tool.schema.number().int().min(60).max(604800).optional(),
        at: tool.schema
          .string()
          .optional()
          .describe("ISO time with a timezone; instead of delaySeconds"),
        body: tool.schema
          .string()
          .optional()
          .describe("JSON text; present = POST with this body"),
      },
      async execute(args) {
        const body: Record<string, unknown> = { url: args.url };
        if (args.delaySeconds !== undefined)
          body.delaySeconds = args.delaySeconds;
        if (args.at !== undefined) body.at = args.at;
        if (args.body !== undefined) body.body = JSON.parse(args.body);
        return pay("/later", body);
      },
    }),
    recent_launches: tool({
      description:
        "pump.fun token launches from the last N minutes (decoded from Solana within about a minute), each with its creator wallet, that wallet's seven-day launch count and the live Google Trends / Polymarket topic its name matches, when one does. Data only, no ratings. Costs $0.005 in USDC per call via x402.",
      args: {
        minutes: tool.schema
          .number()
          .int()
          .min(1)
          .max(1440)
          .optional()
          .describe("Look back this many minutes (default 10)"),
        limit: tool.schema
          .number()
          .int()
          .min(1)
          .max(200)
          .optional()
          .describe("Newest first (default 50)"),
        trendOnly: tool.schema
          .boolean()
          .optional()
          .describe("Only launches matched to a live off-chain trend"),
        creator: tool.schema
          .string()
          .optional()
          .describe("Only launches by this creator wallet (base58)"),
      },
      async execute(args) {
        const body: Record<string, unknown> = {};
        for (const k of ["minutes", "limit", "trendOnly", "creator"] as const) {
          if (args[k] !== undefined) body[k] = args[k];
        }
        return pay("/launches", body);
      },
    }),
    trending_topics: tool({
      description:
        "What is trending right now across Google Trends (US realtime) and Polymarket, merged by topic, strongest first, with score, velocity per hour, a type label (person, brand, event, place, meme, other), the headlines behind it and how many pump.fun launches in the last hour match it. Costs $0.01 in USDC per call via x402.",
      args: {
        hours: tool.schema
          .number()
          .int()
          .min(1)
          .max(48)
          .optional()
          .describe("Topics seen within this many hours (default 6)"),
        limit: tool.schema
          .number()
          .int()
          .min(1)
          .max(100)
          .optional()
          .describe("Strongest first (default 25)"),
        source: tool.schema
          .enum(["google_trends", "polymarket"])
          .optional()
          .describe("Omit for both sources"),
        minScore: tool.schema
          .number()
          .int()
          .min(0)
          .optional()
          .describe("Drop topics below this score"),
      },
      async execute(args) {
        const body: Record<string, unknown> = {};
        for (const k of ["hours", "limit", "source", "minScore"] as const) {
          if (args[k] !== undefined) body[k] = args[k];
        }
        return pay("/trends", body);
      },
    }),
  },
});
