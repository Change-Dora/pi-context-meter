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

/** Output tokens per second of one response; 0 when the provider reported no duration. */
export function formatSpeed(outputTokens: number, durationMs: number | undefined): number {
	if (!durationMs || durationMs <= 0 || !outputTokens) return 0;
	return Math.round((outputTokens / durationMs) * 1000);
}

export default function (pi: ExtensionAPI) {
	pi.on("session_start", async (_event, ctx) => {
		if (ctx.mode !== "tui") return;

		ctx.ui.setFooter((tui, theme, footerData) => {
			const dispose = footerData.onBranchChange(() => tui.requestRender());

			return {
				dispose,
				invalidate() {},
				render(width: number): string[] {
					// Session totals; the last response also gives the speed
					let input = 0;
					let output = 0;
					let cost = 0;
					let speed = 0;
					for (const entry of ctx.sessionManager.getEntries()) {
						if (entry.type !== "message" || entry.message.role !== "assistant") continue;
						const u = entry.message.usage;
						input += u.input + u.cacheRead + u.cacheWrite;
						output += u.output;
						cost += u.cost.total;
						speed = formatSpeed(u.output, entry.message.durationMs);
					}

					// Left: token/cost totals, then the colored context meter
					const totals: string[] = [];
					if (input) totals.push(`↑${fmt(input)}`);
					if (output) totals.push(`↓${fmt(output)}`);
					if (input + output) totals.push(`Σ${fmt(input + output)}`);
					if (speed) totals.push(`⚡${speed}/s`);
					if (cost) totals.push(`$${cost.toFixed(3)}`);

					const usage = ctx.getContextUsage();
					const tokens = usage?.tokens ?? null;
					const contextWindow = usage?.contextWindow ?? ctx.model?.contextWindow ?? 0;
					const meter = tokens === null ? `?/${fmt(contextWindow)}` : `${fmt(tokens)}/${fmt(contextWindow)}`;

					let left = theme.fg(contextColor(tokens), meter);
					const hint = contextHint(tokens);
					if (hint) left += ` ${theme.fg(contextColor(tokens), hint)}`;
					if (totals.length) left = `${theme.fg("dim", `${totals.join(" ")} `)}${left}`;

					// Right: model and thinking level
					const model = ctx.model?.id ?? "no-model";
					const right = theme.fg(
						"dim",
						ctx.model?.reasoning ? `${model} • ${ctx.thinkingLevel || "off"}` : model,
					);

					const leftWidth = visibleWidth(left);
					const rightWidth = visibleWidth(right);
					const statsLine =
						leftWidth + rightWidth + 2 <= width
							? left + " ".repeat(width - leftWidth - rightWidth) + right
							: truncateToWidth(`${left} ${right}`, width, theme.fg("dim", "..."));

					// pwd + git branch + session name
					const home = process.env.HOME || process.env.USERPROFILE;
					let pwd = home && ctx.cwd.startsWith(home) ? `~${ctx.cwd.slice(home.length)}` : ctx.cwd;
					const branch = footerData.getGitBranch();
					if (branch) pwd = `${pwd} (${branch})`;
					const sessionName = ctx.sessionManager.getSessionName();
					if (sessionName) pwd = `${pwd} • ${sessionName}`;

					const lines = [truncateToWidth(theme.fg("dim", pwd), width, theme.fg("dim", "...")), statsLine];

					const statuses = Array.from(footerData.getExtensionStatuses().values())
						.map((text) => text.replace(/[\r\n\t]/g, " ").replace(/ +/g, " ").trim())
						.sort();
					if (statuses.length) {
						lines.push(truncateToWidth(statuses.join(" "), width, theme.fg("dim", "...")));
					}

					return lines;
				},
			};
		});
	});
}
