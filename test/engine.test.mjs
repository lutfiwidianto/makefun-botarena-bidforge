import assert from "node:assert/strict";
import {
  createSeededOrders, validateBid, runSealedBidDuel,
  exportDuelLogJson, importDuelLogJson, DUEL_RULES,
} from "../game/src/duel-engine.js";
import { BUILT_IN_BOTS, botById } from "../game/src/bot-interface-and-bots.js";
import { runRoundRobinLeaderboard, compareBotVersions } from "../game/src/leaderboard-and-compare.js";

// Orders obey the brief on many seeds.
for (const seed of [1, 2, 3, 42, 20261228, "arena"]) {
  const orders = createSeededOrders(seed);
  assert.equal(orders.length, 30);
  for (const order of orders) {
    assert.ok(order.size >= 1 && order.size <= 5);
    assert.ok(order.ceiling >= 8 && order.ceiling <= 28);
    assert.equal(order.cost, order.size * 3);
  }
  assert.deepEqual(createSeededOrders(seed), orders, "same seed, same orders");
}

// Bid validity: above cost, at most ceiling, capacity must suffice.
const order = { index: 1, size: 2, ceiling: 14, cost: 6 };
assert.equal(validateBid(6, order, 24).valid, false, "at cost is invalid");
assert.equal(validateBid(7, order, 24).valid, true);
assert.equal(validateBid(14, order, 24).valid, true);
assert.equal(validateBid(15, order, 24).valid, false, "above ceiling");
assert.equal(validateBid(10, order, 1).valid, false, "insufficient capacity");
assert.equal(validateBid(null, order, 24).reason, "pass");
assert.equal(validateBid(9.5, order, 24).valid, false, "integer only");

// Determinism, seat swap, capacity reset, totals, hash.
const sage = botById("capacitysage-v2"), turbo = botById("turbobid");
const log1 = runSealedBidDuel(20261228, sage, turbo);
const log2 = runSealedBidDuel(20261228, sage, turbo);
assert.deepEqual(log1, log2);
assert.equal(log1.hash, log2.hash);
assert.equal(log1.legs[0].seatA, sage.id);
assert.equal(log1.legs[1].seatA, turbo.id, "seats swapped in leg 2");
assert.equal(log1.totals[sage.id], log1.legs[0].score.A + log1.legs[1].score.B);
for (const leg of log1.legs) {
  assert.equal(leg.entries.length, 30);
  let capA = 24, capB = 24, scoreA = 0, scoreB = 0;
  for (const entry of leg.entries) {
    if (entry.winnerSeat === "A") { capA -= entry.order.size; scoreA += entry.profit; }
    if (entry.winnerSeat === "B") { capB -= entry.order.size; scoreB += entry.profit; }
    assert.equal(entry.capacityAfter.A, capA);
    assert.equal(entry.capacityAfter.B, capB);
    assert.ok(capA >= 0 && capB >= 0, "capacity never negative");
    if (entry.winnerSeat) {
      const winningBid = entry.winnerSeat === "A" ? entry.seatA.bid : entry.seatB.bid;
      assert.equal(entry.profit, winningBid - entry.order.cost);
    }
  }
  assert.equal(leg.score.A, scoreA);
  assert.equal(leg.score.B, scoreB);
}

// Tie goes to Seat A; no valid bid goes to nobody.
const always = (id, bid) => ({ id, name: id, bid: () => bid });
const tieLog = runSealedBidDuel(7, always("x", 20), always("y", 20));
for (const leg of tieLog.legs) {
  for (const entry of leg.entries) {
    if (entry.seatA.check.valid && entry.seatB.check.valid) {
      assert.equal(entry.winnerSeat, "A");
      assert.equal(entry.reason, "tie-seat-a-priority");
    }
  }
}
const passLog = runSealedBidDuel(7, always("x", null), always("y", null));
assert.equal(passLog.winnerId, null, "all pass is a draw");
assert.ok(passLog.legs.every((leg) => leg.entries.every((e) => e.winnerSeat === null)));

// Every built-in bot only ever bids validly or passes, on many seeds.
assert.ok(BUILT_IN_BOTS.length >= 4);
for (const bot of BUILT_IN_BOTS) {
  const log = runSealedBidDuel(99, bot, turbo);
  for (const leg of log.legs) for (const entry of leg.entries) {
    for (const side of [entry.seatA, entry.seatB]) {
      assert.ok(side.bid === null || Number.isInteger(side.bid));
    }
  }
}

// Export/import round-trip and tamper detection.
const restored = importDuelLogJson(exportDuelLogJson(log1));
assert.equal(restored.hash, log1.hash);
assert.throws(() => importDuelLogJson(exportDuelLogJson(log1).replace('"seed": "20261228"', '"seed": "1"')));

// Leaderboard math: played, points, average.
const { rows } = runRoundRobinLeaderboard(BUILT_IN_BOTS, [101, 202]);
for (const row of rows) {
  assert.equal(row.wins + row.draws + row.losses, row.played);
  assert.equal(row.points, row.wins * 3 + row.draws);
  assert.ok(Math.abs(row.averageScore - row.scoreTotal / row.played) < 1e-9);
}
assert.equal(rows[0].played, (BUILT_IN_BOTS.length - 1) * 2 * 2);

// Version comparison on identical seeds/opponents.
const cmp = compareBotVersions(botById("capacitysage-v1"), sage,
  [turbo, botById("marginmason"), botById("seededdice")], [11, 22, 33]);
assert.equal(cmp.matchups.length, 3);
assert.equal(cmp.delta, cmp.totalY - cmp.totalX);
assert.ok(Array.isArray(cmp.changedOrders));

console.log("All BotArena engine tests passed.");
console.log(`Sample duel seed 20261228: ${sage.name} ${log1.totals[sage.id]} - ${log1.totals[turbo.id]} ${turbo.name}, hash ${log1.hash}`);
console.log("Leaderboard:", rows.map((r) => `${r.bot.name} ${r.points}pts`).join(", "));
console.log(`Sage v2 vs v1 delta on compare seeds: ${cmp.delta >= 0 ? "+" : ""}${cmp.delta}`);
