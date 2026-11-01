/**
 * The Signal Desk feeds without any agent framework: one call to a paid route,
 * paid with a voucher or with x402, and the free radar preview. The ElizaOS
 * wiring in index.ts sits on top of this.
 *
 * Payment order: a voucher first (no wallet needed); when it is refused or
 * absent and a key is set, x402. The price is read from the 402 terms and
 * checked against maxUsdPerCall before anything is signed. A call the service
 * cannot answer (bad input, a paused feed) is never charged.
 */

import { x402Client } from "@x402/core/client";
import {
	decodePaymentRequiredHeader,
	decodePaymentResponseHeader,
	encodePaymentSignatureHeader,
} from "@x402/core/http";
import type { PaymentRequired } from "@x402/core/types";
import { toClientEvmSigner } from "@x402/evm";
import { registerExactEvmScheme } from "@x402/evm/exact/client";
import { privateKeyToAccount } from "viem/accounts";

export const DEFAULT_BASE_URL = "https://x402-paywall.huntercarver24.workers.dev";
export const DEFAULT_MAX_USD_PER_CALL = 0.01;
const USDC_DECIMALS = 6;

export type PaidRoute = "/launches" | "/trends";

export interface SignalDeskConfig {
	baseUrl: string;
	voucher: string | null;
	privateKey: `0x${string}` | null;
	maxUsdPerCall: number;
	fetch: typeof fetch;
}

export type CallResult =
	| {
			ok: true;
			data: Record<string, unknown>;
			paidWith: "voucher" | "x402" | "free";
			priceUsd: number | null;
			voucherBalance: string | null;
			transaction: string | null;
	  }
	| { ok: false; status: number; error: string };

/**
 * Settings, from wherever the host keeps them. Throws on a malformed key or
 * cap, so a typo is reported once at start instead of failing every call.
 */
export function configFrom(
	get: (key: string) => unknown,
	fetchImpl: typeof fetch = globalThis.fetch
): SignalDeskConfig {
	const text = (key: string) => {
		const v = get(key);
		return typeof v === "string" && v.trim() !== "" ? v.trim() : null;
	};
	const key = text("SIGNAL_DESK_PRIVATE_KEY");
	if (key !== null && !/^0x[0-9a-fA-F]{64}$/.test(key)) {
		throw new Error(
			"SIGNAL_DESK_PRIVATE_KEY must be a 0x-prefixed 32-byte hex key"
		);
	}
	const maxRaw = text("SIGNAL_DESK_MAX_USD_PER_CALL");
	const max = maxRaw === null ? DEFAULT_MAX_USD_PER_CALL : Number(maxRaw);
	if (!(max > 0 && max <= 1)) {
		throw new Error(
			"SIGNAL_DESK_MAX_USD_PER_CALL must be a dollar amount above 0 and at most 1"
		);
	}
	const voucher = text("SIGNAL_DESK_VOUCHER");
	return {
		baseUrl: (text("SIGNAL_DESK_BASE_URL") ?? DEFAULT_BASE_URL).replace(
			/\/$/,
			""
		),
		voucher,
		privateKey: key as `0x${string}` | null,
		maxUsdPerCall: max,
		fetch: fetchImpl,
	};
}

export const canPay = (cfg: SignalDeskConfig) =>
	cfg.voucher !== null || cfg.privateKey !== null;

const HEADERS = {
	"content-type": "application/json",
	accept: "application/json",
	"user-agent": "plugin-signal-desk/0.1 (elizaos)",
};

async function readJson(res: Response): Promise<unknown> {
	const text = await res.text();
	try {
		return JSON.parse(text);
	} catch {
		return text;
	}
}

function refusal(status: number, body: unknown, prefix = ""): CallResult {
	const message =
		body && typeof body === "object" && "error" in body
			? String((body as { error: unknown }).error)
			: String(body).slice(0, 300);
	return {
		ok: false,
		status,
		error: `${prefix}${message} (HTTP ${status}; nothing was charged)`,
	};
}

/** The x402 path: read the terms, check the price, sign, call again. */
async function payWithX402(
	cfg: SignalDeskConfig,
	url: string,
	payload: string
): Promise<CallResult> {
	const key = cfg.privateKey;
	if (!key) {
		return { ok: false, status: 0, error: "no wallet key configured" };
	}
	const first = await cfg.fetch(url, {
		method: "POST",
		headers: HEADERS,
		body: payload,
	});
	if (first.status !== 402) {
		const body = await readJson(first);
		if (first.ok && body && typeof body === "object") {
			return {
				ok: true,
				data: body as Record<string, unknown>,
				paidWith: "free",
				priceUsd: 0,
				voucherBalance: null,
				transaction: null,
			};
		}
		return refusal(first.status, body);
	}
	const header = first.headers.get("payment-required");
	if (!header) {
		return refusal(402, await readJson(first), "402 without x402 terms: ");
	}
	const terms: PaymentRequired = decodePaymentRequiredHeader(header);
	const maxAtomic = BigInt(
		Math.round(cfg.maxUsdPerCall * 10 ** USDC_DECIMALS)
	);
	const affordable = terms.accepts.filter(
		(a) => /^\d+$/.test(a.amount) && BigInt(a.amount) <= maxAtomic
	);
	if (affordable.length === 0) {
		const quoted = terms.accepts
			.map((a) => `${Number(a.amount) / 10 ** USDC_DECIMALS} on ${a.network}`)
			.join(", ");
		return {
			ok: false,
			status: 402,
			error: `the price (${quoted}) is above SIGNAL_DESK_MAX_USD_PER_CALL ($${cfg.maxUsdPerCall}); nothing was signed or charged`,
		};
	}
	const client = new x402Client();
	registerExactEvmScheme(client, {
		signer: toClientEvmSigner(privateKeyToAccount(key)),
	});
	// The cap again at signing time: only an affordable requirement can be chosen.
	client.registerPolicy((_v, reqs) =>
		reqs.filter((r) => /^\d+$/.test(r.amount) && BigInt(r.amount) <= maxAtomic)
	);
	const signed = await client.createPaymentPayload(terms);
	const paid = await cfg.fetch(url, {
		method: "POST",
		headers: {
			...HEADERS,
			"payment-signature": encodePaymentSignatureHeader(signed),
		},
		body: payload,
	});
	const body = await readJson(paid);
	if (!paid.ok || !body || typeof body !== "object") {
		return refusal(paid.status, body);
	}
	const receipt = paid.headers.get("payment-response");
	let transaction: string | null = null;
	if (receipt) {
		try {
			transaction = decodePaymentResponseHeader(receipt).transaction ?? null;
		} catch {
			transaction = null;
		}
	}
	return {
		ok: true,
		data: body as Record<string, unknown>,
		paidWith: "x402",
		priceUsd: Number(signed.accepted.amount) / 10 ** USDC_DECIMALS,
		voucherBalance: null,
		transaction,
	};
}

/** One paid call: voucher first, then x402 when a key is set. */
export async function callPaidRoute(
	cfg: SignalDeskConfig,
	route: PaidRoute,
	body: Record<string, unknown>
): Promise<CallResult> {
	const url = `${cfg.baseUrl}${route}`;
	const payload = JSON.stringify(body);
	let voucherProblem: CallResult | null = null;
	if (cfg.voucher) {
		const res = await cfg.fetch(url, {
			method: "POST",
			headers: { ...HEADERS, "x-voucher": cfg.voucher },
			body: payload,
		});
		const data = await readJson(res);
		if (res.ok && data && typeof data === "object") {
			return {
				ok: true,
				data: data as Record<string, unknown>,
				paidWith: "voucher",
				priceUsd: null,
				voucherBalance: res.headers.get("x-voucher-balance"),
				transaction: null,
			};
		}
		// A refused voucher (403) falls through to the wallet; any other
		// answer (a paused feed, bad input) would be the same with a wallet.
		voucherProblem = refusal(res.status, data, "voucher: ");
		if (res.status !== 403 || !cfg.privateKey) {
			return voucherProblem;
		}
	}
	if (cfg.privateKey) {
		return payWithX402(cfg, url, payload);
	}
	return (
		voucherProblem ?? {
			ok: false,
			status: 0,
			error:
				"set SIGNAL_DESK_VOUCHER or SIGNAL_DESK_PRIVATE_KEY to call the live feed",
		}
	);
}

/** The free preview: what the radar showed half an hour ago. */
export async function freeRadar(cfg: SignalDeskConfig): Promise<CallResult> {
	const res = await cfg.fetch(`${cfg.baseUrl}/radar.json`, {
		headers: { accept: "application/json", "user-agent": HEADERS["user-agent"] },
	});
	const data = await readJson(res);
	if (!res.ok || !data || typeof data !== "object") {
		return refusal(res.status, data);
	}
	return {
		ok: true,
		data: data as Record<string, unknown>,
		paidWith: "free",
		priceUsd: 0,
		voucherBalance: null,
		transaction: null,
	};
}

/** Whole numbers from a sentence: "last 30 minutes" -> {minutes: 30}; "6 hours" -> {hours: 6}. */
export function windowFromText(text: string): {
	minutes?: number;
	hours?: number;
} {
	const out: { minutes?: number; hours?: number } = {};
	const min = /\b(\d{1,4})\s*(?:min(?:ute)?s?|m)\b/i.exec(text);
	const hr = /\b(\d{1,3})\s*(?:h(?:ou)?rs?|h)\b/i.exec(text);
	if (min) {
		out.minutes = Math.min(1440, Math.max(1, Number(min[1])));
	}
	if (hr) {
		out.hours = Math.min(48, Math.max(1, Number(hr[1])));
	}
	return out;
}
