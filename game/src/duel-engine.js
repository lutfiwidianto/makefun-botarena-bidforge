// BotArena duel engine: sealed-bid delivery orders, fully deterministic.
// Rules: 30 orders (size 1-5, ceiling 8-28), 24 capacity each, cost 3/unit,
// integer bid valid only when cost < bid <= ceiling and capacity suffices,
// lowest valid bid wins, Seat A wins ties, winner earns bid - cost, and the
// same order sequence is played twice with the seats swapped.

export const DUEL_RULES = Object.freeze({
  ordersPerDuel: 30,
  minOrderSize: 1,
  maxOrderSize: 5,
  minCeiling: 8,
  maxCeiling: 28,
  startingCapacity: 24,
  costPerUnit: 3,
  tiePrioritySeat: "A",
});

export function hashSeed(seed) {
  const text = String(seed);
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function createSeededRandom(seed) {
  let state = hashSeed(seed) || 1;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

export function createSeededOrders(seed) {
  const random = createSeededRandom(`orders:${seed}`);
  const orders = [];
  for (let index = 0; index < DUEL_RULES.ordersPerDuel; index++) {
    const size = 1 + Math.floor(random() * 5);
    const cost = size * DUEL_RULES.costPerUnit;
    const tight = random() < 0.16;
    const ceiling = tight
      ? clamp(cost - 2 + Math.floor(random() * 4), DUEL_RULES.minCeiling, DUEL_RULES.maxCeiling)
      : clamp(cost + 3 + Math.floor(random() * 12), DUEL_RULES.minCeiling, DUEL_RULES.maxCeiling);
    orders.push({ index: index + 1, size, ceiling, cost });
  }
  return orders;
}

export function validateBid(bid, order, capacityLeft) {
  if (bid === null || bid === undefined) return { valid: false, reason: "pass" };
  if (!Number.isInteger(bid)) return { valid: false, reason: "not-an-integer" };
  if (capacityLeft < order.size) return { valid: false, reason: "insufficient-capacity" };
  if (bid <= order.cost) return { valid: false, reason: "at-or-below-cost" };
  if (bid > order.ceiling) return { valid: false, reason: "above-ceiling" };
  return { valid: true, reason: "valid" };
}

function visibleState({ seed, leg, order, ordersLeft, seat, botId, capacityLeft, score }) {
  // Exactly what a bot may see: the order, its own capacity/score, time left,
  // and a deterministic random draw so seeded bots stay replayable.
  const random = createSeededRandom(`${seed}:leg${leg}:order${order.index}:${botId}`)();
  return Object.freeze({
    orderIndex: order.index,
    ordersLeft,
    order: Object.freeze({ size: order.size, ceiling: order.ceiling }),
    cost: order.cost,
    capacityLeft,
    score,
    seat,
    random,
  });
}

function decideWinner(seatA, seatB) {
  if (seatA.check.valid && seatB.check.valid) {
    if (seatA.bid < seatB.bid) return { winnerSeat: "A", reason: "lower-bid" };
    if (seatB.bid < seatA.bid) return { winnerSeat: "B", reason: "lower-bid" };
    return { winnerSeat: DUEL_RULES.tiePrioritySeat, reason: "tie-seat-a-priority" };
  }
  if (seatA.check.valid) return { winnerSeat: "A", reason: "only-valid-bid" };
  if (seatB.check.valid) return { winnerSeat: "B", reason: "only-valid-bid" };
  return { winnerSeat: null, reason: "no-valid-bid" };
}

export function explainOrder(entry, nameA, nameB) {
  const a = entry.seatA, b = entry.seatB;
  const fmt = (s, name) => (s.bid === null ? `${name} passed` : `${name} bid ${s.bid}`);
  if (entry.reason === "lower-bid") {
    const winner = entry.winnerSeat === "A" ? nameA : nameB;
    return `${winner} won with the lower valid bid (${fmt(a, nameA)} vs ${fmt(b, nameB)}).`;
  }
  if (entry.reason === "tie-seat-a-priority") {
    return `Equal bids at ${a.bid}: fixed Seat A priority gives the order to ${nameA}.`;
  }
  if (entry.reason === "only-valid-bid") {
    const winner = entry.winnerSeat === "A" ? nameA : nameB;
    const loserCheck = entry.winnerSeat === "A" ? b.check.reason : a.check.reason;
    return `${winner} made the only valid bid; the other side was ${loserCheck.replaceAll("-", " ")}.`;
  }
  return `No valid bid (cost ${entry.order.cost}, ceiling ${entry.order.ceiling}): the order goes to nobody.`;
}

function playLeg(seed, leg, orders, seatABot, seatBBot) {
  const sides = {
    A: { bot: seatABot, capacityLeft: DUEL_RULES.startingCapacity, score: 0, won: 0 },
    B: { bot: seatBBot, capacityLeft: DUEL_RULES.startingCapacity, score: 0, won: 0 },
  };
  const entries = orders.map((order, i) => {
    const bids = {};
    for (const seat of ["A", "B"]) {
      const side = sides[seat];
      const state = visibleState({
        seed, leg, order, ordersLeft: orders.length - i, seat,
        botId: side.bot.id, capacityLeft: side.capacityLeft, score: side.score,
      });
      let bid = null;
      try { bid = side.bot.bid(state); } catch { bid = null; }
      if (bid === undefined) bid = null;
      bids[seat] = { botId: side.bot.id, bid, check: validateBid(bid, order, side.capacityLeft) };
    }
    const { winnerSeat, reason } = decideWinner(bids.A, bids.B);
    let profit = 0;
    if (winnerSeat) {
      const side = sides[winnerSeat];
      profit = bids[winnerSeat].bid - order.cost;
      side.capacityLeft -= order.size;
      side.score += profit;
      side.won += 1;
    }
    return {
      leg, order, seatA: bids.A, seatB: bids.B, winnerSeat, reason, profit,
      capacityAfter: { A: sides.A.capacityLeft, B: sides.B.capacityLeft },
      scoreAfter: { A: sides.A.score, B: sides.B.score },
    };
  });
  return {
    leg,
    seatA: seatABot.id,
    seatB: seatBBot.id,
    entries,
    score: { A: sides.A.score, B: sides.B.score },
    won: { A: sides.A.won, B: sides.B.won },
    capacityLeft: { A: sides.A.capacityLeft, B: sides.B.capacityLeft },
  };
}

export function stableStringify(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(",")}}`;
}

export function hashDuelLog(log) {
  const { hash, ...unsigned } = log;
  const text = stableStringify(unsigned);
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return ((h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(8, "0")).slice(0, 12);
}

export function runSealedBidDuel(seed, botA, botB) {
  const orders = createSeededOrders(seed);
  const leg1 = playLeg(seed, 1, orders, botA, botB);
  const leg2 = playLeg(seed, 2, orders, botB, botA); // seats swapped, capacity reset
  const totals = {
    [botA.id]: leg1.score.A + leg2.score.B,
    [botB.id]: leg1.score.B + leg2.score.A,
  };
  const winnerId = totals[botA.id] === totals[botB.id]
    ? null
    : totals[botA.id] > totals[botB.id] ? botA.id : botB.id;
  const log = {
    app: "BotArena", version: 1, seed: String(seed),
    bots: [botA.id, botB.id], tiePrioritySeat: DUEL_RULES.tiePrioritySeat,
    rules: { ...DUEL_RULES }, orders, legs: [leg1, leg2], totals, winnerId,
  };
  log.hash = hashDuelLog(log);
  return log;
}

export function exportDuelLogJson(log) {
  return JSON.stringify(log, null, 2);
}

export function importDuelLogJson(text) {
  const log = JSON.parse(text);
  if (!log || log.app !== "BotArena" || !Array.isArray(log.legs) || log.legs.length !== 2) {
    throw new Error("Not a BotArena duel log.");
  }
  if (hashDuelLog(log) !== log.hash) throw new Error("Hash mismatch: this log was altered.");
  return log;
}
