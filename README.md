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

Everything else in the footer stays: pwd (with git branch and session name), token totals and cost, model + thinking level on the right, and the statuses other extensions publish. Statuses share one line (sorted, truncated to the terminal width); keys listed in `SOLO_STATUS_KEYS` — `ponytail` today — get their own line at the bottom instead, so they are never cut off.

## Install

```bash
pi install git:github.com/liduojia123/pi-context-meter
```

Pin a version:

```bash
pi install git:github.com/liduojia123/pi-context-meter@v1.0.0
```

Try it once without touching your settings:

```bash
pi -e git:github.com/liduojia123/pi-context-meter
```

Update / remove:

```bash
pi update --extensions
pi remove git:github.com/liduojia123/pi-context-meter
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
