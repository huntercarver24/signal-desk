#!/usr/bin/env node
/**
 * Signal Desk uptime check: everything a paying agent touches, probed for free.
 *
 *   node monitor/check.mjs            exit 0 = healthy, 1 = something a buyer would hit is broken
 *
 * Run every 15 minutes by .github/workflows/monitor.yml; a failed run is what
 * makes GitHub email the repository owner. No dependencies, Node 20+.
 *
 * A failure is checked again 45 seconds later, and only what fails both times
 * counts: one dropped connection is not an outage.
 *
 * Nothing here pays. The one paid route it probes answers 402 with its terms
 * before any work happens, and the request carries the User-Agent below so the
 * paywall's "[x402] knock" log can tell this check from a real caller.
 *
 * Environment (all optional):
 *   PAYWALL_URL                    default https://x402-paywall.huntercarver24.workers.dev
 *   MCP_URL                        default https://x402-mcp.huntercarver24.workers.dev
 *   LAUNCHES_EXPECTED_DOWN_UNTIL   YYYY-MM-DD; until that day a stale launch feed is a
 *                                  warning, not a failure (a known outage, so the check
 *                                  does not email every 15 minutes about it). After it,
 *                                  a stale launch feed fails again on its own.
 */

import { appendFileSync } from "node:fs";

const PAYWALL = (process.env.PAYWALL_URL || "https://x402-paywall.huntercarver24.workers.dev").replace(/\/$/, "");
const MCP = (process.env.MCP_URL || "https://x402-mcp.huntercarver24.workers.dev").replace(/\/$/, "");
const UA = "signal-desk-monitor/1 (+https://github.com/huntercarver24/signal-desk)";
const BASE_MAINNET = "eip155:8453";
const PAID_ROUTES = ["/render", "/screenshot", "/markdown", "/pdf", "/files", "/publish", "/html-to-pdf", "/html-to-image", "/document-to-markdown", "/copy", "/video-clip", "/video-frame", "/text-to-image", "/edit-image", "/inbox", "/ask", "/later", "/launches", "/trends"];
const MCP_TOOLS = ["render_page", "screenshot_page", "page_to_markdown", "page_to_pdf", "host_file", "publish_page", "html_to_pdf", "html_to_image", "document_to_markdown", "copy_file", "video_clip", "video_frame", "text_to_image", "edit_image", "open_inbox", "ask_person", "schedule_callback", "recent_launches", "trending_topics"];
const FILES_HOST = "https://x402-files.huntercarver24.workers.dev";
const STALE = { launchesS: 15 * 60, trendsS: 30 * 60 };

let results = [];
const record = (level, name, detail) => results.push({ level, name, detail });

async function get(url, init = {}) {
	const res = await fetch(url, {
		...init,
		headers: { "user-agent": UA, ...(init.headers || {}) },
		signal: AbortSignal.timeout(20_000),
	});
	const text = await res.text();
	let body = null;
	try {
		body = JSON.parse(text);
	} catch {
		body = null;
	}
	return { res, text, body };
}

async function check(name, run) {
	try {
		await run();
	} catch (err) {
		record("fail", name, err instanceof Error ? err.message : String(err));
	}
}

function expect(cond, message) {
	if (!cond) throw new Error(message);
}

export function launchesExpectedDown(now, until) {
	if (!until || !/^\d{4}-\d{2}-\d{2}$/.test(until)) return false;
	return now.getTime() < Date.parse(`${until}T00:00:00Z`);
}

async function mcpTools(path) {
	const headers = { "content-type": "application/json", accept: "application/json, text/event-stream" };
	const init = await get(`${MCP}${path}`, {
		method: "POST",
		headers,
		body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "signal-desk-monitor", version: "1" } } }),
	});
	expect(init.res.status === 200, `initialize answered ${init.res.status}`);
	const list = await get(`${MCP}${path}`, {
		method: "POST",
		headers,
		body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} }),
	});
	expect(list.res.status === 200, `tools/list answered ${list.res.status}`);
	return { server: init.body?.result?.serverInfo, tools: (list.body?.result?.tools || []).map((t) => t.name) };
}

export async function run(now = new Date()) {
	results = [];
	await check("paywall health", async () => {
		const { res } = await get(`${PAYWALL}/__x402/health`);
		expect(res.status === 200, `answered ${res.status}`);
		record("ok", "paywall health", "200");
	});

	await check("paywall config", async () => {
		const { res, body } = await get(`${PAYWALL}/__x402/config`);
		expect(res.status === 200 && body, `answered ${res.status}`);
		expect(Array.isArray(body.configProblems) && body.configProblems.length === 0, `config problems: ${JSON.stringify(body.configProblems)}`);
		expect(body.network === BASE_MAINNET, `network is ${body.network}, not Base mainnet`);
		const routes = (body.protectedPatterns || []).map((p) => p.pattern);
		expect(JSON.stringify(routes) === JSON.stringify(PAID_ROUTES), `paid routes are ${routes.join(" ")}`);
		record("ok", "paywall config", `Base mainnet, ${routes.length} paid routes, facilitator ${body.facilitator}`);
	});

	await check("402 terms", async () => {
		const { res } = await get(`${PAYWALL}/render`, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: "{}",
		});
		expect(res.status === 402, `POST /render without payment answered ${res.status}, not 402`);
		const header = res.headers.get("payment-required");
		expect(header, "402 without a PAYMENT-REQUIRED header");
		const terms = JSON.parse(Buffer.from(header, "base64").toString("utf8"));
		const accept = terms.accepts?.[0] || {};
		expect(accept.network === BASE_MAINNET && accept.amount === "10000", `terms are ${accept.amount} on ${accept.network}`);
		record("ok", "402 terms", "POST /render asks $0.01 USDC on Base");
	});

	await check("trend radar", async () => {
		const { body } = await get(`${PAYWALL}/intel/health`);
		expect(body, "intel health is not JSON");
		const polled = body.trendsPolledAt ? Date.parse(body.trendsPolledAt) : NaN;
		const age = (now.getTime() - polled) / 1000;
		expect(Number.isFinite(age) && age <= STALE.trendsS, `trend sources last polled ${Number.isFinite(age) ? Math.round(age / 60) + " min ago" : "never"}`);
		record("ok", "trend radar", `sources polled ${Math.round(age / 60)} min ago`);
	});

	await check("files host", async () => {
		const { res, body } = await get(`${FILES_HOST}/health`);
		expect(res.status === 200 && body && body.status === "ok", `health answered ${res.status}`);
		record("ok", "files host", `${FILES_HOST} answers`);
	});

	await check("launch feed", async () => {
		const { body } = await get(`${PAYWALL}/intel/health`);
		expect(body, "intel health is not JSON");
		const lag = body.feedLagSeconds;
		if (typeof lag === "number" && lag <= STALE.launchesS) {
			record("ok", "launch feed", `${Math.round(lag)} s behind the chain`);
			return;
		}
		const detail = `${typeof lag === "number" ? Math.round(lag / 60) + " min" : "unknown"} behind the chain (${body.lastError || "no error recorded"})`;
		if (launchesExpectedDown(now, process.env.LAUNCHES_EXPECTED_DOWN_UNTIL)) {
			record("warn", "launch feed", `${detail}; known outage until ${process.env.LAUNCHES_EXPECTED_DOWN_UNTIL}, paid calls refuse free`);
			return;
		}
		throw new Error(detail);
	});

	await check("MCP full set", async () => {
		const { server, tools } = await mcpTools("/mcp");
		expect(JSON.stringify(tools) === JSON.stringify(MCP_TOOLS), `lists ${tools.join(", ")}`);
		record("ok", "MCP full set", `${server?.name} ${server?.version}: ${tools.join(", ")}`);
	});

	await check("MCP feeds", async () => {
		const { server, tools } = await mcpTools("/feeds/mcp");
		expect(JSON.stringify(tools) === JSON.stringify(["recent_launches", "trending_topics"]), `lists ${tools.join(", ")}`);
		record("ok", "MCP feeds", `${server?.name} ${server?.version}: ${tools.join(", ")}`);
	});

	return results;
}

function report(rows) {
	const mark = { ok: "✓", warn: "!", fail: "✗" };
	const lines = rows.map((r) => `${mark[r.level]} ${r.name}: ${r.detail}`);
	console.log(lines.join("\n"));
	const failed = rows.filter((r) => r.level === "fail").length;
	console.log(failed ? `\n${failed} check(s) failed` : "\nall checks passed");
	if (process.env.GITHUB_STEP_SUMMARY) {
		const table = ["| | check | detail |", "|---|---|---|", ...rows.map((r) => `| ${mark[r.level]} | ${r.name} | ${r.detail.replace(/\|/g, "\\|")} |`)];
		appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${table.join("\n")}\n`);
	}
	return failed;
}

const failures = (rows) => rows.filter((r) => r.level === "fail");

/** One look, or two when the first one fails; what recovered in between is only a warning. */
export async function runTwice(look = run, pause = () => new Promise((done) => setTimeout(done, 45_000))) {
	const first = await look();
	if (failures(first).length === 0) return first;
	console.log(`failed once, looking again in 45 s:\n${failures(first).map((r) => `  ${r.name}: ${r.detail}`).join("\n")}\n`);
	await pause();
	const second = await look();
	const stillFailing = new Set(failures(second).map((r) => r.name));
	const recovered = failures(first).filter((r) => !stillFailing.has(r.name));
	return [...second, ...recovered.map((r) => ({ level: "warn", name: r.name, detail: `failed once, fine 45 s later (${r.detail})` }))];
}

if (import.meta.url === `file://${process.argv[1]}`) {
	const failed = report(await runTwice());
	process.exit(failed ? 1 : 0);
}
