import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	decodePaymentSignatureHeader,
	encodePaymentRequiredHeader,
	encodePaymentResponseHeader,
} from "@x402/core/http";
import type { PaymentRequired } from "@x402/core/types";
import { generatePrivateKey } from "viem/accounts";
import type { IAgentRuntime, Memory } from "@elizaos/core";
import signalDeskPlugin, {
	callPaidRoute,
	configFrom,
	DEFAULT_BASE_URL,
	formatLaunches,
	formatRadar,
	formatTrends,
	launchesAction,
	radarProvider,
	trendsAction,
	windowFromText,
	type SignalDeskConfig,
} from "../src/index";

const BASE = "https://paywall.test";
const VOUCHER = "sdv_abcdefghijklmnopqrstuvwx";

function terms(route: string, amount: string): PaymentRequired {
	return {
		x402Version: 2,
		error: "Payment required",
		resource: { url: `${BASE}${route}`, description: "test", mimeType: "application/json" },
		accepts: [
			{
				scheme: "exact",
				network: "eip155:8453",
				amount,
				asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
				payTo: "0xf18bD01dF01542D5cE1C213abefe353c515b8908",
				maxTimeoutSeconds: 300,
				extra: { name: "USD Coin", version: "2" },
			},
		],
	} as PaymentRequired;
}

const TRENDS = {
	sourcesPolledAt: "2026-11-01T20:55:00.000Z",
	trends: [
		{
			title: "Government Shutdown",
			topicClass: "event",
			score: 200000,
			velocityPerHour: 50000,
			ageMinutes: 95,
			sources: [{ source: "google_trends" }, { source: "polymarket" }],
			context: ["Shutdown enters day 28"],
			launchesMatched: 4,
		},
	],
};

/** A service like the real one: vouchers, x402 terms, paused feeds. */
function fakeService(opts: { amount?: string; status?: number } = {}) {
	const calls: { route: string; voucher: string | null; payment: string | null }[] = [];
	const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
		const url = new URL(typeof input === "string" ? input : input.toString());
		const headers = new Headers(init?.headers);
		const voucher = headers.get("x-voucher");
		const payment = headers.get("payment-signature");
		calls.push({ route: url.pathname, voucher, payment });
		if (url.pathname === "/radar.json") {
			return Response.json({
				delayMinutes: 30,
				feeds: { launches: "paused", trends: "live" },
				trends: [{ title: "apple tv", topicClass: "brand", trendingForMinutes: 80 }],
				launches: [],
			});
		}
		if (opts.status) {
			return Response.json({ error: "the launch feed is 88 minutes behind the chain" }, { status: opts.status });
		}
		if (voucher) {
			return voucher === VOUCHER
				? Response.json(TRENDS, { headers: { "x-voucher-balance": "$1.990" } })
				: Response.json({ error: "Unknown voucher code" }, { status: 403 });
		}
		if (!payment) {
			return new Response("{}", {
				status: 402,
				headers: { "payment-required": encodePaymentRequiredHeader(terms(url.pathname, opts.amount ?? "10000")) },
			});
		}
		const signed = decodePaymentSignatureHeader(payment);
		assert.equal(signed.accepted.amount, opts.amount ?? "10000");
		return Response.json(TRENDS, {
			headers: {
				"payment-response": encodePaymentResponseHeader({
					success: true,
					transaction: "0xfeed",
					network: "eip155:8453",
					payer: "0x0",
				}),
			},
		});
	}) as typeof fetch;
	return { calls, fetchImpl };
}

function cfg(over: Partial<SignalDeskConfig>, fetchImpl: typeof fetch): SignalDeskConfig {
	return { baseUrl: BASE, voucher: null, privateKey: null, maxUsdPerCall: 0.01, fetch: fetchImpl, ...over };
}

describe("settings", () => {
	it("reads the settings, defaults the cap and the URL, and rejects malformed ones", () => {
		const c = configFrom(() => null);
		assert.equal(c.baseUrl, DEFAULT_BASE_URL);
		assert.equal(c.maxUsdPerCall, 0.01);
		assert.equal(c.voucher, null);
		const key = generatePrivateKey();
		const set = configFrom(
			(k) =>
				({
					SIGNAL_DESK_VOUCHER: ` ${VOUCHER} `,
					SIGNAL_DESK_PRIVATE_KEY: key,
					SIGNAL_DESK_MAX_USD_PER_CALL: "0.005",
					SIGNAL_DESK_BASE_URL: "https://other.test/",
				})[k]
		);
		assert.equal(set.voucher, VOUCHER);
		assert.equal(set.privateKey, key);
		assert.equal(set.maxUsdPerCall, 0.005);
		assert.equal(set.baseUrl, "https://other.test");
		assert.throws(() => configFrom((k) => (k === "SIGNAL_DESK_PRIVATE_KEY" ? "abc" : null)));
		assert.throws(() => configFrom((k) => (k === "SIGNAL_DESK_MAX_USD_PER_CALL" ? "5" : null)));
	});

	it("reads windows from a sentence", () => {
		assert.deepEqual(windowFromText("last 20 minutes"), { minutes: 20 });
		assert.deepEqual(windowFromText("over 6 hours"), { hours: 6 });
		assert.deepEqual(windowFromText("in 3h"), { hours: 3 });
		assert.deepEqual(windowFromText("99999 minutes"), {}, "five digits is not a window");
		assert.deepEqual(windowFromText("anything new?"), {});
	});
});

describe("paying for a call", () => {
	it("spends a voucher without touching a wallet", async () => {
		const svc = fakeService();
		const r = await callPaidRoute(cfg({ voucher: VOUCHER }, svc.fetchImpl), "/trends", {});
		assert.equal(r.ok, true);
		assert.ok(r.ok && r.paidWith === "voucher" && r.voucherBalance === "$1.990");
		assert.deepEqual(svc.calls.map((c) => c.payment), [null]);
	});

	it("falls back from a refused voucher to x402, reading the price before signing", async () => {
		const svc = fakeService();
		const r = await callPaidRoute(
			cfg({ voucher: "sdv_zzzzzzzzzzzzzzzzzzzzzzzz", privateKey: generatePrivateKey() }, svc.fetchImpl),
			"/trends",
			{ hours: 6 }
		);
		assert.ok(r.ok && r.paidWith === "x402");
		assert.ok(r.ok && r.priceUsd === 0.01 && r.transaction === "0xfeed");
		assert.deepEqual(
			svc.calls.map((c) => [c.voucher !== null, c.payment !== null]),
			[
				[true, false],
				[false, false],
				[false, true],
			],
			"voucher refused, terms read once, one paid call"
		);
	});

	it("refuses a price above the cap before signing anything", async () => {
		const svc = fakeService({ amount: "50000" });
		const r = await callPaidRoute(cfg({ privateKey: generatePrivateKey() }, svc.fetchImpl), "/trends", {});
		assert.equal(r.ok, false);
		assert.match(r.ok ? "" : r.error, /above SIGNAL_DESK_MAX_USD_PER_CALL.*nothing was signed or charged/);
		assert.equal(svc.calls.length, 1);
	});

	it("passes a paused feed through as free, and says what to set when nothing can pay", async () => {
		const svc = fakeService({ status: 503 });
		const r = await callPaidRoute(cfg({ privateKey: generatePrivateKey() }, svc.fetchImpl), "/launches", {});
		assert.match(r.ok ? "" : r.error, /88 minutes behind the chain \(HTTP 503; nothing was charged\)/);
		const none = await callPaidRoute(cfg({}, fakeService().fetchImpl), "/trends", {});
		assert.match(none.ok ? "" : none.error, /set SIGNAL_DESK_VOUCHER or SIGNAL_DESK_PRIVATE_KEY/);
	});
});

describe("summaries", () => {
	it("states the trend, the launches and the preview plainly, with the disclaimer", () => {
		const t = formatTrends(TRENDS);
		assert.match(t, /1\. Government Shutdown \[event\]: score 200000, \+50000\/h, Google Trends \+ Polymarket, trending 95 min, 4 new coins match\. Headline: Shutdown enters day 28/);
		assert.match(t, /Data only; not trading advice\./);
		const l = formatLaunches({
			window: { minutes: 30 },
			launches: [
				{
					name: "Shutdown Cat",
					symbol: "SCAT",
					ageSeconds: 180,
					creatorLaunches7d: 1,
					trend: { title: "Government Shutdown" },
					links: { pumpfun: "https://pump.fun/coin/X" },
				},
				{ name: "Plain", symbol: "PLN", ageSeconds: 60, creatorLaunches7d: 12, trend: null },
			],
		});
		assert.match(l, /^2 pump\.fun launches in the last 30 minutes, 1 named after a live trend:/);
		assert.match(l, /- Shutdown Cat \(SCAT\), 3 min ago, named after "Government Shutdown"; its creator launched 1 coin in 7 days\. https:\/\/pump\.fun\/coin\/X/);
		assert.match(l, /- Plain \(PLN\), 1 min ago; its creator launched 12 coins in 7 days\./);
		assert.equal(formatLaunches({ window: { minutes: 5 }, launches: [] }), "No pump.fun launches in the last 5 minutes match the request.");
		const p = formatRadar({ delayMinutes: 30, feeds: { launches: "paused", trends: "live" }, trends: [{ title: "apple tv", topicClass: "brand" }], launches: [] });
		assert.match(p, /Paused right now: launch feed\. Topics trending at least 30 min: apple tv \[brand\]\./);
	});
});

describe("the ElizaOS plugin", () => {
	function runtime(settings: Record<string, string>, fetchImpl: typeof fetch): IAgentRuntime {
		globalThis.fetch = fetchImpl;
		return { getSetting: (k: string) => settings[k] ?? null } as unknown as IAgentRuntime;
	}
	const message = (text: string) => ({ content: { text } }) as unknown as Memory;

	it("offers the paid actions only when something can pay, and answers through the callback", async () => {
		const realFetch = globalThis.fetch;
		try {
			const svc = fakeService();
			assert.equal(await trendsAction.validate(runtime({}, svc.fetchImpl), message("x")), false);
			const rt = runtime({ SIGNAL_DESK_VOUCHER: VOUCHER, SIGNAL_DESK_BASE_URL: BASE }, svc.fetchImpl);
			assert.equal(await trendsAction.validate(rt, message("x")), true);
			const said: string[] = [];
			const result = await trendsAction.handler(rt, message("what is trending in the last 3 hours"), undefined, undefined, async (c) => {
				said.push(String(c.text));
				return [];
			});
			assert.ok(result && result.success);
			assert.match(said[0], /Government Shutdown/);
			assert.match(said[0], /Paid with a voucher, \$1\.990 left\./);
			assert.equal(svc.calls[0].route, "/trends");

			await launchesAction.handler(rt, message("show all new launches in the last 10 minutes"), undefined, undefined, async () => []);
			assert.equal(svc.calls[1].route, "/launches");

			const radar = await radarProvider.get(rt, message(""), {} as never);
			assert.match(String(radar.text), /Signal Desk radar, 30 minutes late \(free preview\)\./);
			assert.equal(svc.calls[2].payment, null);
			assert.equal(signalDeskPlugin.actions?.length, 2);
		} finally {
			globalThis.fetch = realFetch;
		}
	});
});
