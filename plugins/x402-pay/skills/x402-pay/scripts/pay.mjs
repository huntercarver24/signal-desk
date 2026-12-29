#!/usr/bin/env node
// Pay one Signal Desk route with x402 and print the answer.
//   X402_PRIVATE_KEY=0x... node pay.mjs /render '{"url":"https://example.com"}'
//   X402_PRIVATE_KEY=0x... node pay.mjs /screenshot '{"url":"https://example.com","fullPage":true}'
//   X402_PRIVATE_KEY=0x... node pay.mjs /markdown '{"url":"https://example.com"}'
//   X402_PRIVATE_KEY=0x... node pay.mjs /pdf '{"url":"https://example.com","pdfFormat":"A4"}'
//   X402_PRIVATE_KEY=0x... node pay.mjs /files --file ./input.png [ttlHours]
//   X402_PRIVATE_KEY=0x... node pay.mjs /publish --file ./report.html [ttlHours]
//   X402_PRIVATE_KEY=0x... node pay.mjs /later '{"url":"https://httpbin.org/get","delaySeconds":60}'
//   X402_PRIVATE_KEY=0x... node pay.mjs /launches '{"minutes":10,"trendOnly":true}'
//   X402_PRIVATE_KEY=0x... node pay.mjs /trends '{"hours":6,"limit":25}'
// X402_BASE_URL overrides the host (default https://x402-paywall.huntercarver24.workers.dev).
import { readFileSync, writeFileSync } from "node:fs";
import { basename, extname } from "node:path";
import { privateKeyToAccount } from "viem/accounts";
import { x402Client } from "@x402/core/client";
import { decodePaymentRequiredHeader } from "@x402/core/http";
import { toClientEvmSigner } from "@x402/evm";
import { registerExactEvmScheme } from "@x402/evm/exact/client";
import { wrapFetchWithPayment, decodePaymentResponseHeader } from "@x402/fetch";

const BASE_URL =
  process.env.X402_BASE_URL ||
  "https://x402-paywall.huntercarver24.workers.dev";
const PRIVATE_KEY = process.env.X402_PRIVATE_KEY;
const [, , route, ...rest] = process.argv;

if (!PRIVATE_KEY || !route || !route.startsWith("/")) {
  console.error(
    "Usage: X402_PRIVATE_KEY=0x... node pay.mjs </render|/screenshot|/markdown|/pdf|/files|/publish|/html-to-pdf|/html-to-image|/document-to-markdown|/copy|/video-clip|/video-frame|/text-to-image|/edit-image|/inbox|/ask|/later|/launches|/trends> '<json body>' | --file <path> [ttlHours]",
  );
  process.exit(2);
}

const TYPES = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".pdf": "application/pdf",
  ".txt": "text/plain",
  ".md": "text/markdown",
  ".json": "application/json",
  ".csv": "text/csv",
  ".html": "text/html",
  ".zip": "application/zip",
  ".avif": "image/avif",
  ".mp4": "video/mp4",
  ".mov": "video/quicktime",
  ".webm": "video/webm",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".m4a": "audio/mp4",
  ".glb": "model/gltf-binary",
};

const endpoint = `${BASE_URL}${route}`;
const headers = {
  "Content-Type": "application/json",
  Accept: "application/json",
};
let body;
if (rest[0] === "--file") {
  const file = rest[1];
  const bytes = readFileSync(file);
  const contentType =
    TYPES[extname(file).toLowerCase()] || "application/octet-stream";
  const ttlHours = rest[2] ? Number(rest[2]) : undefined;
  if (contentType === "application/json") {
    // A JSON body is read as the upload form, so a JSON file goes inside one.
    body = JSON.stringify({
      data: bytes.toString("base64"),
      contentType,
      filename: basename(file),
      ttlHours,
    });
  } else {
    body = bytes;
    headers["Content-Type"] = contentType;
    headers["X-Filename"] = encodeURIComponent(basename(file));
    if (ttlHours) headers["X-TTL-Hours"] = String(ttlHours);
  }
  console.error(`${file}: ${bytes.length} bytes as ${contentType}`);
} else {
  body = JSON.stringify(JSON.parse(rest[0] || "{}"));
}

// 1. Terms first, so the price is known before anything is signed.
const first = await fetch(endpoint, { method: "POST", headers, body });
if (first.status !== 402) {
  console.error(
    `Expected 402 with terms, got ${first.status}: ${(await first.text()).slice(0, 500)}`,
  );
  process.exit(1);
}
const terms = decodePaymentRequiredHeader(
  first.headers.get("payment-required"),
);
const accept = terms.accepts[0];
console.error(
  `402: ${Number(accept.amount) / 1e6} USDC on ${accept.network} to ${accept.payTo} for ${terms.resource.url}`,
);

// 2. Pay and call again.
const account = privateKeyToAccount(PRIVATE_KEY);
const client = new x402Client();
registerExactEvmScheme(client, { signer: toClientEvmSigner(account) });
const payingFetch = wrapFetchWithPayment(fetch, client);
const res = await payingFetch(endpoint, { method: "POST", headers, body });

const receipt = res.headers.get("payment-response");
const contentType = res.headers.get("content-type") || "";
if (!res.ok) {
  console.error(
    `${res.status} (not charged): ${(await res.text()).slice(0, 2000)}`,
  );
  process.exit(1);
}
if (contentType.includes("application/json")) {
  const data = await res.json();
  if (typeof data.data === "string" && data.mimeType) {
    const ext = data.mimeType.includes("pdf") ? "pdf" : "png";
    const file = `x402-${Date.now()}.${ext}`;
    writeFileSync(file, Buffer.from(data.data, "base64"));
    delete data.data;
    data.savedTo = file;
  }
  console.log(JSON.stringify(data, null, 2));
} else {
  const ext = contentType.includes("pdf") ? "pdf" : "png";
  const file = `x402-${Date.now()}.${ext}`;
  writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  console.log(
    JSON.stringify(
      {
        savedTo: file,
        contentType,
        finalUrl: res.headers.get("x-render-final-url"),
        title: res.headers.get("x-render-title"),
      },
      null,
      2,
    ),
  );
}
console.error(
  receipt
    ? `settled: ${JSON.stringify(decodePaymentResponseHeader(receipt))}`
    : "no settlement receipt: nothing was charged",
);
