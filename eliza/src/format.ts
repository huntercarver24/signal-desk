/**
 * Short, plain summaries of the three answers, for an agent to read or relay.
 * The shapes are the service's JSON (README of github.com/huntercarver24/signal-desk).
 */

import type { CallResult } from "./client.js";

const SOURCE: Record<string, string> = {
	google_trends: "Google Trends",
	polymarket: "Polymarket",
};

const DISCLAIMER = "Data only; not trading advice.";

interface Trend {
	title?: string;
	topicClass?: string | null;
	score?: number;
	velocityPerHour?: number | null;
	ageMinutes?: number;
	sources?: { source?: string }[];
	context?: string[];
	launchesMatched?: number;
}

interface Launch {
	name?: string;
	symbol?: string;
	ageSeconds?: number;
	creatorLaunches7d?: number;
	trend?: { title?: string } | null;
	links?: { pumpfun?: string };
}

const list = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
const clock = (iso: unknown) =>
	typeof iso === "string" ? `${iso.slice(11, 16)} UTC` : "unknown time";

/** How the call was paid, in one clause. */
export function paidLine(r: Extract<CallResult, { ok: true }>): string {
	if (r.paidWith === "voucher") {
		return r.voucherBalance
			? `Paid with a voucher, ${r.voucherBalance} left.`
			: "Paid with a voucher.";
	}
	if (r.paidWith === "x402") {
		const price = r.priceUsd === null ? "" : ` $${r.priceUsd}`;
		return `Paid${price} in USDC on Base with x402${r.transaction ? ` (tx ${r.transaction})` : ""}.`;
	}
	return "Free.";
}

export function formatTrends(data: Record<string, unknown>, max = 10): string {
	const trends = list<Trend>(data.trends).slice(0, max);
	if (trends.length === 0) {
		return `No live topics right now (sources polled ${clock(data.sourcesPolledAt)}).`;
	}
	const lines = trends.map((t, i) => {
		const sources = (t.sources ?? [])
			.map((s) => SOURCE[s.source ?? ""] ?? s.source)
			.join(" + ");
		const velocity =
			typeof t.velocityPerHour === "number" && t.velocityPerHour !== 0
				? `, ${t.velocityPerHour > 0 ? "+" : ""}${t.velocityPerHour}/h`
				: "";
		const coins = t.launchesMatched ?? 0;
		const headline = t.context?.[0] ? ` Headline: ${t.context[0]}` : "";
		return `${i + 1}. ${t.title}${t.topicClass ? ` [${t.topicClass}]` : ""}: score ${t.score}${velocity}, ${sources}, trending ${t.ageMinutes} min, ${coins} new coin${coins === 1 ? "" : "s"} match.${headline}`;
	});
	return `Trending now (sources polled ${clock(data.sourcesPolledAt)}), strongest first:\n${lines.join("\n")}\n${DISCLAIMER}`;
}

export function formatLaunches(data: Record<string, unknown>, max = 15): string {
	const all = list<Launch>(data.launches);
	const window = (data.window as { minutes?: number } | undefined)?.minutes;
	if (all.length === 0) {
		return `No pump.fun launches in the last ${window ?? "few"} minutes match the request.`;
	}
	const matched = all.filter((l) => l.trend).length;
	const lines = all.slice(0, max).map((l) => {
		const age = Math.round((l.ageSeconds ?? 0) / 60);
		const trend = l.trend?.title ? `, named after "${l.trend.title}"` : "";
		const creator =
			typeof l.creatorLaunches7d === "number"
				? `; its creator launched ${l.creatorLaunches7d} coin${l.creatorLaunches7d === 1 ? "" : "s"} in 7 days`
				: "";
		return `- ${l.name} (${l.symbol}), ${age} min ago${trend}${creator}. ${l.links?.pumpfun ?? ""}`.trimEnd();
	});
	const more = all.length > max ? `\n(${all.length - max} more in the data.)` : "";
	return `${all.length} pump.fun launch${all.length === 1 ? "" : "es"} in the last ${window} minutes, ${matched} named after a live trend:\n${lines.join("\n")}${more}\n${DISCLAIMER}`;
}

export function formatRadar(data: Record<string, unknown>): string {
	const delay = data.delayMinutes ?? 30;
	const trends = list<{ title?: string; topicClass?: string | null; trendingForMinutes?: number }>(
		data.trends
	);
	const launches = list<{ name?: string; symbol?: string; trend?: string; minutesAgo?: number }>(
		data.launches
	);
	const feeds = data.feeds as { launches?: string; trends?: string } | undefined;
	const paused = [
		feeds?.launches === "paused" ? "launch feed" : null,
		feeds?.trends === "paused" ? "trend sources" : null,
	].filter(Boolean);
	const parts = [
		`Signal Desk radar, ${delay} minutes late (free preview).`,
		paused.length ? `Paused right now: ${paused.join(" and ")}.` : "",
		trends.length
			? `Topics trending at least ${delay} min: ${trends.map((t) => `${t.title}${t.topicClass ? ` [${t.topicClass}]` : ""}`).join("; ")}.`
			: "",
		launches.length
			? `Coins named after a trend: ${launches.map((l) => `${l.name} (${l.symbol}) -> ${l.trend}, ${l.minutesAgo} min ago`).join("; ")}.`
			: "No trend-matched coin in the preview window.",
		"The live feed (last 30 minutes, full lists, scores, creator history) is the paid SIGNAL_DESK_TRENDS / SIGNAL_DESK_LAUNCHES actions.",
	];
	return parts.filter(Boolean).join(" ");
}
