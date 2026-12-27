// Round-robin leaderboard and side-by-side bot version comparison.
// Both run the real duel engine on identical seeds, never canned results.

import { runSealedBidDuel } from "./duel-engine.js";

export const LEADERBOARD_SEEDS = [101, 202, 303];
export const COMPARE_SEEDS = [11, 22, 33, 44, 55];

export function runRoundRobinLeaderboard(bots, seeds = LEADERBOARD_SEEDS) {
  const table = new Map(bots.map((bot) => [bot.id, {
    bot, played: 0, wins: 0, draws: 0, losses: 0, points: 0, scoreTotal: 0,
  }]));
  const matrix = new Map();
  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < bots.length; j++) {
      // Each pair in both seat orders; each duel itself swaps seats per leg.
      for (const [first, second] of [[bots[i], bots[j]], [bots[j], bots[i]]]) {
        for (const seed of seeds) {
          const log = runSealedBidDuel(seed, first, second);
          for (const bot of [first, second]) {
            const row = table.get(bot.id);
            row.played += 1;
            row.scoreTotal += log.totals[bot.id];
            if (log.winnerId === null) { row.draws += 1; row.points += 1; }
            else if (log.winnerId === bot.id) { row.wins += 1; row.points += 3; }
            else row.losses += 1;
          }
          const key = `${bots[i].id}|${bots[j].id}`;
          const cell = matrix.get(key) ?? { aWins: 0, draws: 0, bWins: 0 };
          if (log.winnerId === null) cell.draws += 1;
          else if (log.winnerId === bots[i].id) cell.aWins += 1;
          else cell.bWins += 1;
          matrix.set(key, cell);
        }
      }
    }
  }
  const rows = [...table.values()]
    .map((row) => ({ ...row, averageScore: row.scoreTotal / Math.max(1, row.played) }))
    .sort((a, b) => b.points - a.points || b.averageScore - a.averageScore);
  return { rows, matrix, seeds, duelsPerPair: seeds.length * 2 };
}

function changedOrders(logX, logY, versionX, versionY, opponent) {
  const changes = [];
  for (let leg = 0; leg < 2; leg++) {
    for (let i = 0; i < 30; i++) {
      const ex = logX.legs[leg].entries[i];
      const ey = logY.legs[leg].entries[i];
      const kindX = ex.winnerSeat === null ? "nobody"
        : (leg === 0 ? ex.winnerSeat === "A" : ex.winnerSeat === "B") ? "version" : "opponent";
      const kindY = ey.winnerSeat === null ? "nobody"
        : (leg === 0 ? ey.winnerSeat === "A" : ey.winnerSeat === "B") ? "version" : "opponent";
      const winnerX = kindX === "version" ? versionX.name : kindX === "opponent" ? opponent.name : "nobody";
      const winnerY = kindY === "version" ? versionY.name : kindY === "opponent" ? opponent.name : "nobody";
      if (kindX !== kindY) {
        changes.push({
          seed: logX.seed, leg: leg + 1, order: ex.order,
          winnerX, winnerY, profitX: ex.profit, profitY: ey.profit,
          opponent: opponent.name,
        });
      }
    }
  }
  return changes;
}

export function compareBotVersions(versionX, versionY, opponents, seeds = COMPARE_SEEDS) {
  const matchups = [];
  const allChanges = [];
  let totalX = 0, totalY = 0, winsX = 0, winsY = 0, draws = 0;
  for (const opponent of opponents) {
    let scoreX = 0, scoreY = 0;
    for (const seed of seeds) {
      const logX = runSealedBidDuel(seed, versionX, opponent);
      const logY = runSealedBidDuel(seed, versionY, opponent);
      scoreX += logX.totals[versionX.id];
      scoreY += logY.totals[versionY.id];
      if (logX.winnerId === versionX.id) winsX += 1;
      else if (logX.winnerId === null) draws += 1;
      if (logY.winnerId === versionY.id) winsY += 1;
      else if (logY.winnerId === null) draws += 1;
      allChanges.push(...changedOrders(logX, logY, versionX, versionY, opponent));
    }
    totalX += scoreX; totalY += scoreY;
    matchups.push({ opponent, scoreX, scoreY, delta: scoreY - scoreX });
  }
  return {
    versionX, versionY, opponents, seeds, matchups,
    totalX, totalY, delta: totalY - totalX, winsX, winsY, draws,
    changedOrders: allChanges,
  };
}
