/**
 * Context meter footer.
 *
 * Replaces the built-in footer so the context readout is colored by tokens used:
 *   <= 256k green, <= 512k yellow, > 512k red.
 * Everything else in the footer (pwd, tokens, cost, model, extension statuses) stays.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";

const GREEN_MAX = 256_000;
const YELLOW_MAX = 512_000;
const COMPACT_AT = 200_000;

/** Status keys that get their own footer line, after the shared status line, in this order. */
const SOLO_STATUS_KEYS = ["ponytail"];

/**
 * Extension statuses -> footer lines. Everything shares one line (sorted), except the keys in
 * SOLO_STATUS_KEYS, which each get their own line at the bottom.
 */
export function groupStatusLines(statuses: [string, string][]): string[] {
	const clean = statuses
		.map(([key, text]) => ({ key, text: text.replace(/[\r\n\t]/g, " ").replace(/ +/g, " ").trim() }))
		.filter((status) => status.text);
	const shared = clean
		.filter((status) => !SOLO_STATUS_KEYS.includes(status.key))
		.map((status) => status.text)
		.sort()
		.join(" ");
	const solo = SOLO_STATUS_KEYS.map((key) =>
		clean
			.filter((status) => status.key === key)
			.map((status) => status.text)
			.join(" "),
	);
	return [shared, ...solo].filter(Boolean);
}

export function contextColor(tokens: number | null): "dim" | "success" | "warning" | "error" {
	if (tokens === null) return "dim";
	if (tokens <= GREEN_MAX) return "success";
	if (tokens <= YELLOW_MAX) return "warning";
	return "error";
}

/** Nudge shown next to the meter once the context gets expensive. */
export function contextHint(tokens: number | null): string {
	if (tokens === null || tokens < COMPACT_AT) return "";
	if (tokens > YELLOW_MAX) return "💬 该换会话啦";
	return "🗜 该压缩啦";
}

function fmt(n: number): string {
	if (n < 1000) return `${n}`;
	if (n < 10_000) return `${(n / 1000).toFixed(1)}k`;
	if (n < 1_000_000) return `${Math.round(n / 1000)}k`;
	return `${(n / 1_000_000).toFixed(1)}M`;
}

/**
 * Two-column line: left content, right content pushed to the edge. When they do not fit, the
 * left side shrinks first and the right side is kept whole (it is the shorter, labelled half).
 */
export function joinColumns(
	left: string,
	right: string,
	width: number,
	ellipsis: string,
	widthOf: (s: string) => number = visibleWidth,
	truncate: (s: string, w: number, e: string) => string = truncateToWidth,
): string {
	const leftWidth = widthOf(left);
	const rightWidth = widthOf(right);
	if (leftWidth + rightWidth + 1 <= width) return left + " ".repeat(width - leftWidth - rightWidth) + right;
	const room = width - rightWidth - 1;
	if (room < 12) return truncate(`${left} ${right}`, width, ellipsis);
	return `${truncate(left, room, ellipsis)} ${right}`;
}

/** Share of prompt tokens that came from the cache, 0-100; 0 when nothing was cached. */
export function cacheHitRate(input: number, cacheWrite: number, cacheRead: number): number {
	const prompt = input + cacheWrite + cacheRead;
	if (!prompt) return 0;
	return Math.round((cacheRead / prompt) * 100);
}

/** Output tokens per second of one response; 0 when the provider reported no duration. */
export function formatSpeed(outputTokens: number, durationMs: number | undefined): number {
	if (!durationMs || durationMs <= 0 || !outputTokens) return 0;
	return Math.round((outputTokens / durationMs) * 1000);
}

export default function (pi: ExtensionAPI) {
	// Speed runs from the first streamed chunk to the end of the response, so queueing
	// and time-to-first-token do not drag it down. durationMs (request start to end)
	// stays as the fallback for responses that were not streamed through this process.
	let requestStartedAt = 0;
	let firstChunkAt = 0;
	let measuredSpeed = 0;

	pi.on("message_start", async (event) => {
		if (event.message.role !== "assistant") return;
		requestStartedAt = Date.now();
		firstChunkAt = 0;
	});

	pi.on("message_update", async (event) => {
		if (event.message.role !== "assistant" || firstChunkAt) return;
		firstChunkAt = Date.now();
	});

	pi.on("message_end", async (event) => {
		if (event.message.role !== "assistant") return;
		const from = firstChunkAt || requestStartedAt;
		const ms = from ? Date.now() - from : 0;
		const speed = ms > 300 ? formatSpeed(event.message.usage.output, ms) : 0;
		if (speed) measuredSpeed = speed;
		requestStartedAt = 0;
		firstChunkAt = 0;
	});

	pi.on("session_start", async (_event, ctx) => {
		if (ctx.mode !== "tui") return;

		ctx.ui.setFooter((tui, theme, footerData) => {
			const dispose = footerData.onBranchChange(() => tui.requestRender());

			return {
				dispose,
				invalidate() {},
				render(width: number): string[] {
					// Session totals. Cache reads are counted separately: the same cached prefix
					// is re-read every turn, so folding it in dwarfs real usage.
					let input = 0;
					let output = 0;
					let cacheRead = 0;
					let cacheWrite = 0;
					let cost = 0;
					let fallbackSpeed = 0;
					for (const entry of ctx.sessionManager.getEntries()) {
						if (entry.type !== "message" || entry.message.role !== "assistant") continue;
						const u = entry.message.usage;
						input += u.input;
						output += u.output;
						cacheRead += u.cacheRead;
						cacheWrite += u.cacheWrite;
						cost += u.cost.total;
						fallbackSpeed = formatSpeed(u.output, entry.message.durationMs);
					}

					// Left: token/cost totals, then the colored context meter
					const totals: string[] = [];
					if (input) totals.push(`↑${fmt(input)}`);
					if (output) totals.push(`↓${fmt(output)}`);
					if (cacheRead) totals.push(`R${fmt(cacheRead)}`);
					if (cacheWrite) totals.push(`W${fmt(cacheWrite)}`);
					const fresh = input + cacheWrite + output;
					if (fresh) totals.push(`Σ${fmt(fresh)}`);
					if (cacheRead) totals.push(`H${cacheHitRate(input, cacheWrite, cacheRead)}%`);
					const speed = measuredSpeed || fallbackSpeed;
					if (speed) totals.push(`⚡${speed}/s`);
					if (cost) totals.push(`$${cost.toFixed(3)}`);

					const usage = ctx.getContextUsage();
					const tokens = usage?.tokens ?? null;
					const contextWindow = usage?.contextWindow ?? ctx.model?.contextWindow ?? 0;
					const meter = tokens === null ? `?/${fmt(contextWindow)}` : `${fmt(tokens)}/${fmt(contextWindow)}`;

					let meterText = theme.fg(contextColor(tokens), meter);
					const hint = contextHint(tokens);
					if (hint) meterText += ` ${theme.fg(contextColor(tokens), hint)}`;
					const totalsText = theme.fg("dim", totals.join(" "));

					// Row 1: pwd (+ branch, session) on the left, model + thinking level on the right
					const home = process.env.HOME || process.env.USERPROFILE;
					let pwd = home && ctx.cwd.startsWith(home) ? `~${ctx.cwd.slice(home.length)}` : ctx.cwd;
					const branch = footerData.getGitBranch();
					if (branch) pwd = `${pwd} (${branch})`;
					const sessionName = ctx.sessionManager.getSessionName();
					if (sessionName) pwd = `${pwd} • ${sessionName}`;
					const model = theme.fg(
						"dim",
						ctx.model?.reasoning
							? `${ctx.model.id} • ${ctx.thinkingLevel || "off"}`
							: (ctx.model?.id ?? "no-model"),
					);

					// Row 2: session totals on the left, context meter (+ hint) on the right
					const lines = [
						joinColumns(theme.fg("dim", pwd), model, width, theme.fg("dim", "...")),
						totalsText ? joinColumns(totalsText, meterText, width, theme.fg("dim", "...")) : meterText,
					];
					for (const line of groupStatusLines(Array.from(footerData.getExtensionStatuses()))) {
						lines.push(truncateToWidth(line, width, theme.fg("dim", "...")));
					}

					return lines;
				},
			};
		});
	});
}
