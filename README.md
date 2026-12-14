# pi-context-meter

A [Pi](https://pi.dev) extension that replaces the built-in footer so the context usage readout is colored by tokens used:

| Tokens used | Color |
|---|---|
| ≤ 256k | green |
| ≤ 512k | yellow |
| > 512k | red |

The stats line reads (session totals unless noted):

| Field | Meaning |
|---|---|
| `↑` | input tokens, uncached |
| `↓` | output tokens |
| `R` | cache read tokens |
| `W` | cache write tokens |
| `Σ` | `input + cacheWrite + output` — real new tokens; cache reads excluded because the same prefix is re-read every turn |
| `H` | cache hit rate: `cacheRead / (input + cacheWrite + cacheRead)`, shown once anything was cached |
| `⚡` | output tok/s of the last response, first streamed chunk to end (time-to-first-token excluded) |
| `52k/1.0M` | context tokens used / context window, colored by the table above |
| `$` | reported cost, only when the provider returns one |

Everything else in the footer stays, laid out in two columns per row:

```
~/Project/Nexora-Ops (main)                     deepseek-v4.1-flash • high
↑1.6M ↓162k R27.6M Σ1.8M H94% ⚡46/s                     233k/1.0M 🗜 该压缩啦
OpenCode Go 5h 98% · 周 99% · 月 93%
🐴 ponytail: ⚡ FULL
```

Row 1 is pwd (with git branch and session name) on the left and model + thinking level on the right; row 2 is session totals on the left and the context meter with its hint on the right. The right half is kept whole when space runs out — the left half is truncated first. Remaining rows are the statuses other extensions publish: they share one line (sorted, truncated to the terminal width), except keys listed in `SOLO_STATUS_KEYS` — `ponytail` today — which get their own line at the bottom so they are never cut off. A session with no assistant messages yet shows the meter on its own.

## Install

```bash
pi install git:github.com/Change-Dora/pi-context-meter
```

Pin a version:

```bash
pi install git:github.com/Change-Dora/pi-context-meter@v1.0.0
```

Try it once without touching your settings:

```bash
pi -e git:github.com/Change-Dora/pi-context-meter
```

Update / remove:

```bash
pi update --extensions
pi remove git:github.com/Change-Dora/pi-context-meter
```

## Manual install

Copy `extensions/context-meter.ts` into `~/.pi/agent/extensions/`, then restart Pi or run `/reload`.

## Tune

Edit the two constants at the top of `extensions/context-meter.ts`:

```ts
const GREEN_MAX = 256_000;
const YELLOW_MAX = 512_000;
```

Thresholds are absolute token counts, so on a model with a 200k context window the meter stays green. Above 1M it stays red.
