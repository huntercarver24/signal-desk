/**
 * plugin-signal-desk: the Signal Desk feeds as ElizaOS actions and a provider.
 *
 *   SIGNAL_DESK_TRENDS    what is trending on Google Trends and Polymarket now,
 *                         with velocity and how many new pump.fun coins match
 *                         ($0.01 a call)
 *   SIGNAL_DESK_LAUNCHES  new pump.fun coins, by default only those named after a
 *                         live trend, with each creator's 7-day launch count
 *                         ($0.005 a call)
 *   SIGNAL_DESK_RADAR     provider: the same, 30 minutes late, free
 *
 * Settings: SIGNAL_DESK_VOUCHER (free calls from the operator) and/or
 * SIGNAL_DESK_PRIVATE_KEY (pays with x402, USDC on Base), SIGNAL_DESK_MAX_USD_PER_CALL
 * (default 0.01), SIGNAL_DESK_BASE_URL. Without a voucher or a key the paid
 * actions stay hidden and only the free provider works.
 */

import type {
	Action,
	ActionResult,
	HandlerCallback,
	IAgentRuntime,
	Memory,
	Plugin,
	Provider,
} from "@elizaos/core";
import {
	callPaidRoute,
	canPay,
	configFrom,
	freeRadar,
	windowFromText,
	type CallResult,
	type SignalDeskConfig,
} from "./client.js";
import { formatLaunches, formatRadar, formatTrends, paidLine } from "./format.js";

export * from "./client.js";
export * from "./format.js";

function settings(runtime: IAgentRuntime): SignalDeskConfig {
	return configFrom((key) => runtime.getSetting(key));
}

function safeSettings(runtime: IAgentRuntime): SignalDeskConfig | null {
	try {
		return settings(runtime);
	} catch {
		return null;
	}
}

async function reply(
	result: CallResult,
	format: (data: Record<string, unknown>) => string,
	callback: HandlerCallback | undefined,
	action: string
): Promise<ActionResult> {
	const text = result.ok
		? `${format(result.data)}\n${paidLine(result)}`
		: `Signal Desk could not answer: ${result.error}`;
	await callback?.({ text, actions: [action], source: "signal-desk" });
	return result.ok
		? { success: true, text, data: result.data }
		: { success: false, text, error: result.error };
}

export const trendsAction: Action = {
	name: "SIGNAL_DESK_TRENDS",
	similes: ["TRENDING_TOPICS", "WHAT_IS_TRENDING", "PUMPFUN_TRENDS", "TREND_RADAR"],
	description:
		"Get what is trending right now on Google Trends and Polymarket (sports left out), strongest first, with velocity, a headline and how many new pump.fun coins already match each topic. Costs $0.01 per call (voucher or USDC on Base via x402).",
	validate: async (runtime: IAgentRuntime) => {
		const cfg = safeSettings(runtime);
		return cfg !== null && canPay(cfg);
	},
	handler: async (runtime, message: Memory, _state, _options, callback) => {
		const { hours } = windowFromText(message.content?.text ?? "");
		const result = await callPaidRoute(settings(runtime), "/trends", {
			hours: hours ?? 6,
			limit: 25,
		});
		return reply(result, (d) => formatTrends(d), callback, "SIGNAL_DESK_TRENDS");
	},
	examples: [
		[
			{ name: "{{user}}", content: { text: "What's trending right now that memecoins might ride?" } },
			{
				name: "{{agent}}",
				content: { text: "Checking the trend radar.", actions: ["SIGNAL_DESK_TRENDS"] },
			},
		],
	],
};

export const launchesAction: Action = {
	name: "SIGNAL_DESK_LAUNCHES",
	similes: ["NEW_PUMPFUN_COINS", "PUMPFUN_LAUNCHES", "NEW_MEMECOINS", "TREND_COINS"],
	description:
		"List pump.fun tokens launched in the last N minutes (default 30). By default only coins named after a live Google Trends or Polymarket topic; say 'all launches' for every one. Each comes with its creator's 7-day launch count and a pump.fun link. Costs $0.005 per call (voucher or USDC on Base via x402).",
	validate: async (runtime: IAgentRuntime) => {
		const cfg = safeSettings(runtime);
		return cfg !== null && canPay(cfg);
	},
	handler: async (runtime, message: Memory, _state, _options, callback) => {
		const text = message.content?.text ?? "";
		const { minutes, hours } = windowFromText(text);
		const window = minutes ?? (hours ? Math.min(1440, hours * 60) : 30);
		const result = await callPaidRoute(settings(runtime), "/launches", {
			minutes: window,
			limit: 50,
			trendOnly: !/\ball\s+(?:new\s+)?(?:launch|coin|token)/i.test(text),
		});
		return reply(result, (d) => formatLaunches(d), callback, "SIGNAL_DESK_LAUNCHES");
	},
	examples: [
		[
			{ name: "{{user}}", content: { text: "Any new pump.fun coins named after a trend in the last 20 minutes?" } },
			{
				name: "{{agent}}",
				content: { text: "Looking at the last 20 minutes of launches.", actions: ["SIGNAL_DESK_LAUNCHES"] },
			},
		],
	],
};

export const radarProvider: Provider = {
	name: "SIGNAL_DESK_RADAR",
	description:
		"Free: trending topics and trend-named pump.fun coins as they were 30 minutes ago.",
	dynamic: true,
	get: async (runtime: IAgentRuntime) => {
		const cfg = safeSettings(runtime) ?? configFrom(() => null);
		const result = await freeRadar(cfg);
		if (!result.ok) {
			return { text: `Signal Desk radar unavailable: ${result.error}` };
		}
		return { text: formatRadar(result.data), data: result.data };
	},
};

export const signalDeskPlugin: Plugin = {
	name: "signal-desk",
	description:
		"pump.fun launches matched to Google Trends and Polymarket topics, paid per call with x402 or a voucher; free 30-minute-late preview.",
	actions: [trendsAction, launchesAction],
	providers: [radarProvider],
	init: async (_config, runtime) => {
		// Fail loudly at start on a malformed key or cap, not on every call.
		settings(runtime);
	},
};

export default signalDeskPlugin;
