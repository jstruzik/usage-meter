<img src="docs/band.png" alt="The usage-meter band on a budget plan: $4.27 for the session at the left, November's bar at 38% with $463.60 left of $750.00 in the middle, and $12/day at the right">

# usage-meter <img src=".claude-plugin/icon.png" align="right" width="120" alt="" />

A Claude Code mod that shows your usage in a row above the prompt. What it shows depends on your plan.

> This is a fork of [blairj09/usage-meter](https://github.com/blairj09/usage-meter). It adds the prompt cache reading, a shorter budget bar and a quicker start.

- **Session cost** at the left: what the current session has cost so far.
- **Prompt cache** beside it: `● cache 47m` while the main conversation's cache entry is warm, with the time left before it lapses (five minutes or an hour, whichever the API reported). It turns yellow in the last fifth of that time, then reads `○ cache cold · 84k to re-cache`: the tokens your next message will pay to write again. The reading is saved per session, so a session you open again shows it before you send anything. Subagents have caches of their own and are not counted.
- **On a budget plan** (a monthly extra-usage limit, as on Enterprise): a slim bar for the month and how much of the budget is left, as `Nov ▬▬ $463.60 left of $750` (block characters in a terminal).
  - **Forecast** at the right edge: the daily rate over the last 7 days (or the month so far). If the budget will run out before the month ends, it adds that date (`$42/day · runs out Nov 24`). The bar and forecast turn yellow, then red, as that date gets closer.
  - A **toast** the first time the month's usage crosses 50%, 75% and 90%, once per month across all your sessions.
- **On a subscription** (Pro or Max): two bars, the current 5-hour session in the middle and the week at the right edge. Each bar turns yellow at 75% and red at 90%. The session cost reads `at API rates`, in fainter text, since a subscription is not billed by the token.

<img src="docs/band-subscription.png" alt="The usage-meter band on a subscription: $4.27 at API rates for the session at the left, a 5h bar at 34% in the middle, and a week bar at 61% at the right">

> **Note:** The monthly budget comes from the Claude desktop app's usage tool, so it shows only in the desktop app's Code tab. In `claude` in a plain terminal, you get the session cost and, on a subscription, the 5-hour and weekly bars.

## Install

At the prompt of a Claude Code terminal session:

```
/plugin install usage-meter --marketplace jstruzik/usage-meter
```

Answer `y` to add the marketplace, then press Enter to install at the user scope.

From a shell:

```bash
claude plugin install usage-meter --marketplace jstruzik/usage-meter
```

In the desktop app, where `/plugin` does not run: click **+** next to the prompt box, then **Plugins** → **Add marketplace** with `jstruzik/usage-meter`, then **Add plugin**.

A mod installed at the user scope from a terminal also loads in the desktop app's Code tab.


## Uninstall

```bash
claude plugin uninstall usage-meter
```
