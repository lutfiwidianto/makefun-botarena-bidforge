// Bot interface: a bot is { id, name, tagline, bid(state) } where
// state = { orderIndex, ordersLeft, order: { size, ceiling }, cost,
//           capacityLeft, score, seat, random }
// bid(state) returns one hidden integer bid, or null to pass.
// Every built-in bot below is deterministic: same state, same bid.

function bidForMargin(state, margin) {
  const { size, ceiling } = state.order;
  if (state.capacityLeft < size) return null;
  const bid = Math.min(ceiling, state.cost + Math.max(1, Math.round(margin)));
  return bid > state.cost ? bid : null;
}

function valueDensity(state) {
  return (state.order.ceiling - state.cost) / state.order.size;
}

export const BOT_INTERFACE_EXAMPLE = `export const myBot = {
  id: "my-bot",
  name: "MyBot",
  tagline: "What it optimises for",
  bid(state) {
    // state.order.size, state.order.ceiling, state.cost,
    // state.capacityLeft, state.ordersLeft, state.random
    if (state.capacityLeft < state.order.size) return null; // pass
    const bid = state.cost + 2;
    return bid <= state.order.ceiling ? bid : null;
  },
};`;

export const BUILT_IN_BOTS = [
  {
    id: "turbobid", name: "TurboBid", color: "#ffb020",
    tagline: "Bids low to win volume",
    bid: (s) => bidForMargin(s, s.order.size),
  },
  {
    id: "marginmason", name: "MarginMason", color: "#ff6b9d",
    tagline: "Holds out for fat margins",
    bid(s) {
      if (s.order.ceiling - s.cost < 4) return null;
      return bidForMargin(s, (s.order.ceiling - s.cost) * 0.6);
    },
  },
  {
    id: "capacitysage-v1", name: "CapacitySage v1", color: "#38d6c4",
    tagline: "Adapts margin to capacity left",
    bid(s) {
      const pressure = s.capacityLeft / Math.max(1, s.ordersLeft);
      const margin = pressure > 1.4 ? 2 : pressure > 0.8 ? 4 : 7;
      return bidForMargin(s, margin);
    },
  },
  {
    id: "capacitysage-v2", name: "CapacitySage v2", color: "#4da3ff",
    tagline: "v1 + value density, reserves, endgame spend",
    bid(s) {
      const density = valueDensity(s);
      const room = s.order.ceiling - s.cost;
      // Reserve capacity for high value-density orders; spend it in the endgame.
      if (s.ordersLeft > 8 && (density < 0.8 || (s.order.size >= 4 && density < 1.3))) return null;
      const margin = s.ordersLeft <= 8
        ? Math.min(4, room * 0.6)
        : Math.min(8, Math.max(2, room * 0.6));
      return bidForMargin(s, margin);
    },
  },
  {
    id: "seededdice", name: "SeededDice", color: "#b78bff",
    tagline: "Seeded pseudo-random, fully replayable",
    bid(s) {
      if (s.random < 0.14) return null;
      const room = s.order.ceiling - s.cost;
      if (room < 1) return null;
      return bidForMargin(s, 1 + Math.floor(s.random * room));
    },
  },
  {
    id: "ceilingsniper", name: "CeilingSniper", color: "#ff8a5c",
    tagline: "Waits, then bids near the ceiling",
    bid(s) {
      // Patient: only single-unit orders early, then snipes near the ceiling late.
      if (s.ordersLeft > 8 && s.order.size > 1) return null;
      return bidForMargin(s, s.order.ceiling - s.cost - 1);
    },
  },
  {
    id: "frugalfox", name: "FrugalFox", color: "#9be15d",
    tagline: "Only small, profitable orders",
    bid(s) {
      if (s.order.size > 3 || s.order.ceiling - s.cost < 5) return null;
      return bidForMargin(s, 2);
    },
  },
];

export function botById(id) {
  return BUILT_IN_BOTS.find((bot) => bot.id === id) ?? BUILT_IN_BOTS[0];
}
