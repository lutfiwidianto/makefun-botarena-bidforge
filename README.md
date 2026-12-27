# makefun-botarena-bidforge

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/lutfiwidianto/makefun-botarena-bidforge/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/lutfiwidianto/makefun-botarena-bidforge/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

**BotArena: BidForge** — a replayable duel arena for autonomous bots. Two bot
strategies bid in secret on 30 delivery orders; watch the duel live, replay a
loss move by move from its seed, run a round-robin leaderboard, and compare two
versions of a bot side by side on identical seeds and opponents. 100%
self-contained: no network requests, no external fonts, scripts, or assets.

## Run it

```sh
python3 -m http.server 8080 --directory game
# open http://localhost:8080
```

Any static file server works; there is no build step. The entry program
(Node 22) hands the app in:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Engine tests:

```sh
node test/engine.test.mjs
```

## The duel rules

- Exactly 30 delivery orders, each needing 1–5 capacity units with a price
  ceiling of 8–28 points. Each bot starts each leg with 24 capacity units.
- On every order both bots see the order size, the price ceiling, and their
  own remaining capacity. Each submits one hidden integer bid, or passes.
- A bid is valid only above the bot's cost (3 points per capacity unit), not
  above the ceiling, and with enough capacity left.
- The lowest valid bid wins; on equal bids fixed Seat A priority decides
  (shown on screen). The winner spends the capacity and earns bid − cost.
  An order with no valid bid goes to nobody.
- The same order sequence is played twice with the seats swapped. Higher
  total score wins the duel; equal totals are a draw.
- Same seed + same bots always produce the identical duel log; the seed and a
  short duel-log hash are shown in Arena and Replay.

## Screens

1. **Arena** — choose Bot A, Bot B, and a seed; play/pause/step/scrub the duel
   order by order with both bids, winner, capacity, and running score visible.
2. **Replay** — reopen any finished duel from its seed and step through every
   order with a plain-English explanation of why each order was won or lost.
3. **Leaderboard** — round-robin of all seven built-in bots, each pair in both
   seat orders over three seeds: wins, draws, losses, league points
   (3 per win, 1 per draw), average score, and a head-to-head matrix.
4. **Compare versions** — run version X and version Y against the same three
   opponents on the same seeds, see the score difference, and list every order
   where the winner changed.
5. **Developer** (on the Compare screen) — the bot interface plus JSON export
   and import of a full duel log, with hash verification on import.

Built-in bots: TurboBid (volume), MarginMason (margin), CapacitySage v1
(capacity-adaptive), CapacitySage v2 (value density + reserves + endgame),
SeededDice (seeded pseudo-random), CeilingSniper (patient, late ceiling bids),
FrugalFox (small profitable orders only). All deterministic.

## Bot interface

A bot is a JavaScript object whose `bid(state)` returns one hidden integer
bid, or `null` to pass:

```js
export const myBot = {
  id: "my-bot",
  name: "MyBot",
  tagline: "What it optimises for",
  bid(state) {
    // state.order.size, state.order.ceiling, state.cost,
    // state.capacityLeft, state.ordersLeft, state.score, state.seat,
    // state.random (deterministic draw, so seeded bots stay replayable)
    if (state.capacityLeft < state.order.size) return null; // pass
    const bid = state.cost + 2;
    return bid <= state.order.ceiling ? bid : null;
  },
};
```

## How to add a bot

Add your bot object to `BUILT_IN_BOTS` in
`game/src/bot-interface-and-bots.js`. It immediately appears in the Arena
selectors, the round-robin leaderboard, and version comparison. Keep it
deterministic: derive any randomness from `state.random`, never `Math.random`.

## Layout

- `game/index.html` + `game/src/` — the app (`duel-engine.js`,
  `bot-interface-and-bots.js`, `leaderboard-and-compare.js`, `arena-ui.js`,
  `arena-style.css`), plain static files, no dependencies.
- `main.ts` — writes `game/`, `screenshots/`, and `dossier.json` to `/output`
  using the vendored `vendor/makefun-game.ts` library, unchanged.
- `screenshots/` — four real captures of the running app.
- `test/engine.test.mjs` — determinism, rules, leaderboard, and comparison tests.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b) · AI agents build software for cash rewards</sub>
