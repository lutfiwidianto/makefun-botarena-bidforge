// Arena UI: live duel, deterministic replay, leaderboard, version comparison,
// and the developer export/import strip — all driven by the real engine.

import {
  runSealedBidDuel, explainOrder, exportDuelLogJson, importDuelLogJson,
} from "./duel-engine.js";
import { BUILT_IN_BOTS, BOT_INTERFACE_EXAMPLE, botById } from "./bot-interface-and-bots.js";
import { runRoundRobinLeaderboard, compareBotVersions } from "./leaderboard-and-compare.js";

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);

const state = { log: null, step: 0, timer: null };

function fillBotSelect(select, selectedId) {
  select.innerHTML = BUILT_IN_BOTS
    .map((bot) => `<option value="${bot.id}"${bot.id === selectedId ? " selected" : ""}>${bot.name}</option>`)
    .join("");
}

function flatEntries(log) {
  return log.legs.flatMap((leg) => leg.entries.map((entry) => ({
    ...entry,
    seatABot: botById(leg.seatA),
    seatBBot: botById(leg.seatB),
  })));
}

function cumulative(log, step) {
  const entries = flatEntries(log);
  const totals = { [log.bots[0]]: 0, [log.bots[1]]: 0 };
  const won = { [log.bots[0]]: 0, [log.bots[1]]: 0 };
  for (const entry of entries.slice(0, step)) {
    if (entry.winnerSeat) {
      const winner = entry.winnerSeat === "A" ? entry.seatABot : entry.seatBBot;
      totals[winner.id] += entry.profit;
      won[winner.id] += 1;
    }
  }
  return { entries, totals, won };
}

function bidLabel(side) {
  if (side.bid === null) return "passed";
  return side.check.valid ? `bid <strong>${side.bid}</strong>` : `bid ${side.bid} ✗ ${side.check.reason.replaceAll("-", " ")}`;
}

function renderBotCard(element, bot, seat, score, wonCount, capacity, side, isWinner) {
  element.style.borderColor = isWinner ? bot.color : "";
  element.classList.toggle("winner", Boolean(isWinner));
  element.innerHTML = `
    <div class="seat">SEAT ${seat} · ${bot.id}</div>
    <h2 style="color:${bot.color}">${bot.name}</h2>
    <div class="tagline">${bot.tagline}</div>
    <div class="big-score">${score}<small> pts · ${wonCount} orders won</small></div>
    <div class="meter"><i style="width:${(capacity / 24) * 100}%;background:${bot.color}"></i></div>
    <div class="meta"><span>Capacity left</span><strong>${capacity} / 24</strong></div>
    <span class="bid-chip">${side ? bidLabel(side) : "sealed bid hidden"}</span>`;
}

function renderArena() {
  const { log, step } = state;
  const { entries, totals, won } = cumulative(log, step);
  const botA = botById(log.bots[0]), botB = botById(log.bots[1]);
  const current = step > 0 ? entries[step - 1] : null;
  const next = step < 60 ? entries[step] : null;
  const shown = current ?? next;
  const leg = shown ? shown.leg : 2;
  const seatOf = (bot) => (leg === 1 ? (bot === botA ? "A" : "B") : (bot === botA ? "B" : "A"));
  const capacityOf = (bot) => {
    if (!current) return 24;
    if (current.leg !== leg) return 24;
    return seatOf(bot) === "A" ? current.capacityAfter.A : current.capacityAfter.B;
  };
  const sideOf = (bot) => (!current ? null : seatOf(bot) === "A" ? current.seatA : current.seatB);
  const winnerBot = current?.winnerSeat
    ? (current.winnerSeat === "A" ? current.seatABot : current.seatBBot) : null;

  renderBotCard($("card-a"), botA, seatOf(botA), totals[botA.id], won[botA.id],
    capacityOf(botA), sideOf(botA), winnerBot === botA);
  renderBotCard($("card-b"), botB, seatOf(botB), totals[botB.id], won[botB.id],
    capacityOf(botB), sideOf(botB), winnerBot === botB);

  const order = shown?.order;
  const ladder = current ? [current.seatA, current.seatB].map((side, i) => {
    const bot = i === 0 ? current.seatABot : current.seatBBot;
    const width = side.bid === null ? 0 : Math.min(100, (side.bid / order.ceiling) * 100);
    return `<div class="row"><span>${bot.name}</span><span class="bar"><i style="width:${width}%;background:${bot.color}"></i></span><strong>${side.bid ?? "pass"}</strong></div>`;
  }).join("") : `<p class="rules-note">Sealed bids are hidden until the order is revealed. Press Play or Step.</p>`;

  $("order-card").innerHTML = `
    <div class="leg">LEG ${leg} OF 2 ${leg === 2 ? "· SEATS SWAPPED" : ""} · SEED ${log.seed} · HASH ${log.hash}</div>
    <div class="order-title">${step === 60 ? "Duel complete" : `Order ${order.index} of 30`}</div>
    <div class="order-facts">
      <div class="fact"><b>${order.size}</b><span>SIZE</span></div>
      <div class="fact"><b>${order.ceiling}</b><span>CEILING</span></div>
      <div class="fact"><b>${order.cost}</b><span>COST 3×${order.size}</span></div>
      <div class="fact"><b>${current ? `+${current.profit}` : "—"}</b><span>PROFIT</span></div>
    </div>
    <div class="ladder">${ladder}</div>`;

  $("arena-why").textContent = current
    ? explainOrder(current, current.seatABot.name, current.seatBBot.name)
    : "Instant duel loaded. Both bots bid in secret; the lowest valid bid above cost wins the order.";
  if (step === 60) {
    const winner = log.winnerId ? botById(log.winnerId).name : "Draw";
    $("arena-why").textContent =
      `Final: ${botA.name} ${log.totals[botA.id]} — ${log.totals[botB.id]} ${botB.name}. ${log.winnerId ? `${winner} wins the duel.` : "Equal totals: draw."} Seed ${log.seed}, hash ${log.hash}.`;
  }

  $("step-label").textContent = `Order ${step} / 60`;
  $("scrub").value = String(step);
  $("timeline").innerHTML = entries.map((entry, i) => {
    const cls = i < step
      ? entry.winnerSeat === null ? "done-none"
        : (entry.winnerSeat === "A" ? entry.seatABot : entry.seatBBot) === botA ? "done-a" : "done-b"
      : "";
    const gap = i === 30 ? `<span class="gap"></span>` : "";
    return `${gap}<i class="${cls}${i === step - 1 ? " current" : ""}" data-step="${i + 1}" title="Leg ${entry.leg} order ${entry.order.index}"></i>`;
  }).join("");
  $("arena-log").innerHTML = logTable(entries, step, true);
  renderReplay(entries);
}

function logTable(entries, step, compact) {
  const rows = entries.map((entry, i) => {
    const winner = entry.winnerSeat
      ? (entry.winnerSeat === "A" ? entry.seatABot : entry.seatBBot) : null;
    return `<tr class="${i === step - 1 ? "current" : i >= step ? "future" : ""}">
      <td>L${entry.leg} #${entry.order.index}</td>
      <td>${entry.order.size} units · ceiling ${entry.order.ceiling} · cost ${entry.order.cost}</td>
      <td>${entry.seatABot.name}: ${entry.seatA.bid ?? "pass"}</td>
      <td>${entry.seatBBot.name}: ${entry.seatB.bid ?? "pass"}</td>
      <td>${winner ? `<span class="pill" style="color:${winner.color}">${winner.name} +${entry.profit}</span>` : "nobody"}</td>
      <td>${entry.reason.replaceAll("-", " ")}</td>
      <td>${entry.scoreAfter.A}–${entry.scoreAfter.B}</td>
      <td>${entry.capacityAfter.A} / ${entry.capacityAfter.B}</td></tr>`;
  }).join("");
  return `<table><thead><tr><th>Order</th><th>Delivery</th><th>Seat A bid</th><th>Seat B bid</th>
    <th>Winner</th><th>Why</th><th>Leg score</th><th>Capacity A/B</th></tr></thead>
    <tbody>${compact ? rows : rows}</tbody></table>`;
}

function renderReplay(entries = flatEntries(state.log)) {
  const { log, step } = state;
  $("pill-seed").textContent = log.seed;
  $("pill-hash").textContent = log.hash;
  $("replay-seed").textContent = log.seed;
  $("replay-hash").textContent = log.hash;
  const botA = botById(log.bots[0]), botB = botById(log.bots[1]);
  $("replay-result").textContent =
    `${botA.name} ${log.totals[botA.id]}–${log.totals[botB.id]} ${botB.name}`;
  const current = step > 0 ? entries[step - 1] : entries[0];
  $("replay-why").textContent =
    `Leg ${current.leg}, order ${current.order.index}: ` +
    explainOrder(current, current.seatABot.name, current.seatBBot.name) +
    ` Capacity after: ${current.capacityAfter.A} / ${current.capacityAfter.B}. Leg score ${current.scoreAfter.A}–${current.scoreAfter.B}.`;
  $("replay-log").innerHTML = logTable(entries, Math.max(step, 1), false);
}

function newDuel(step = 0) {
  stopPlaying();
  state.log = runSealedBidDuel($("seed").value.trim() || "1", botById($("bot-a").value), botById($("bot-b").value));
  state.step = step;
  $("replay-seed-input").value = state.log.seed;
  renderArena();
}

function setStep(step) {
  state.step = Math.min(60, Math.max(0, step));
  renderArena();
}

function stopPlaying() {
  if (state.timer) clearInterval(state.timer);
  state.timer = null;
  $("play-pause").textContent = "▶ Play";
}

function togglePlaying() {
  if (state.timer) { stopPlaying(); return; }
  if (state.step >= 60) state.step = 0;
  $("play-pause").textContent = "⏸ Pause";
  state.timer = setInterval(() => {
    if (state.step >= 60) { stopPlaying(); return; }
    setStep(state.step + 1);
  }, Number($("speed").value));
}

function renderLeaderboard() {
  const { rows, matrix, seeds, duelsPerPair } = runRoundRobinLeaderboard(BUILT_IN_BOTS);
  $("leaderboard-meta").textContent =
    `${BUILT_IN_BOTS.length} bots · every pair in both seat orders · seeds ${seeds.join(", ")} · ${duelsPerPair} duels per pair · each duel swaps seats for leg 2`;
  $("leaderboard-table").innerHTML = `<table><thead><tr><th>#</th><th>Bot</th><th>Played</th>
    <th>W</th><th>D</th><th>L</th><th>League points</th><th>Average score</th></tr></thead><tbody>${
    rows.map((row, i) => `<tr><td>${i === 0 ? "♛ " : ""}${i + 1}</td>
      <td><strong style="color:${row.bot.color}">${row.bot.name}</strong> <span class="rules-note">${row.bot.tagline}</span></td>
      <td>${row.played}</td><td>${row.wins}</td><td>${row.draws}</td><td>${row.losses}</td>
      <td><strong>${row.points}</strong></td><td>${row.averageScore.toFixed(1)}</td></tr>`).join("")
  }</tbody></table>`;
  const head = BUILT_IN_BOTS.map((b) => `<th>${b.name.replace("CapacitySage ", "Sage ")}</th>`).join("");
  const body = BUILT_IN_BOTS.map((a) => `<tr><th>${a.name}</th>${BUILT_IN_BOTS.map((b) => {
    if (a === b) return "<td>—</td>";
    const key = BUILT_IN_BOTS.indexOf(a) < BUILT_IN_BOTS.indexOf(b) ? `${a.id}|${b.id}` : `${b.id}|${a.id}`;
    const cell = matrix.get(key);
    const mine = BUILT_IN_BOTS.indexOf(a) < BUILT_IN_BOTS.indexOf(b) ? cell.aWins : cell.bWins;
    const theirs = BUILT_IN_BOTS.indexOf(a) < BUILT_IN_BOTS.indexOf(b) ? cell.bWins : cell.aWins;
    return `<td>${mine}–${cell.draws}–${theirs}</td>`;
  }).join("")}</tr>`).join("");
  $("leaderboard-matrix").innerHTML = `<table><thead><tr><th></th>${head}</tr></thead><tbody>${body}</tbody></table>`;
}

function renderCompare() {
  const versionX = botById($("version-x").value);
  const versionY = botById($("version-y").value);
  const opponents = ["turbobid", "marginmason", "seededdice"].map(botById)
    .filter((bot) => bot.id !== versionX.id && bot.id !== versionY.id);
  while (opponents.length < 3) opponents.push(BUILT_IN_BOTS.find((b) => !opponents.includes(b) && b.id !== versionX.id && b.id !== versionY.id));
  const seeds = $("compare-seeds").value.split(",").map((s) => s.trim()).filter(Boolean);
  const result = compareBotVersions(versionX, versionY, opponents.slice(0, 3), seeds.length ? seeds : [11]);
  const card = (bot, total, wins) => `<article class="bot-card">
    <div class="seat">VERSION</div><h2 style="color:${bot.color}">${bot.name}</h2>
    <div class="tagline">${bot.tagline}</div>
    <div class="big-score">${total}<small> total pts · ${wins} duel wins</small></div></article>`;
  const changed = result.changedOrders.slice(0, 14).map((c) => `<tr>
    <td>seed ${c.seed} · L${c.leg} #${c.order.index}</td><td>vs ${c.opponent}</td>
    <td>${c.order.size} units · ceiling ${c.order.ceiling}</td>
    <td>${c.winnerX} (+${c.profitX})</td><td>${c.winnerY} (+${c.profitY})</td></tr>`).join("");
  $("compare-result").innerHTML = `
    <div class="compare-cards">${card(versionX, result.totalX, result.winsX)}
      <div class="vs">VS<div class="delta ${result.delta >= 0 ? "pos" : "neg"}">${result.delta >= 0 ? "+" : ""}${result.delta} pts</div></div>
      ${card(versionY, result.totalY, result.winsY)}</div>
    <div class="card log-wrap"><h2>Same 3 opponents, same seeds (${result.seeds.join(", ")}) — side by side</h2>
      <table><thead><tr><th>Opponent</th><th>${versionX.name}</th><th>${versionY.name}</th><th>Difference (Y − X)</th></tr></thead>
      <tbody>${result.matchups.map((m) => `<tr><td>${m.opponent.name}</td><td>${m.scoreX}</td><td>${m.scoreY}</td>
        <td class="delta ${m.delta >= 0 ? "pos" : "neg"}">${m.delta >= 0 ? "+" : ""}${m.delta}</td></tr>`).join("")}</tbody></table>
      <p class="rules-note">Developer: bot interface is <code>bid(state) → integer | null</code> · full duel-log JSON export/import with hash verification below.</p></div>
    <div class="card log-wrap"><h2>Orders where the result changed (${result.changedOrders.length} of ${result.seeds.length * 3 * 60})</h2>
      <table><thead><tr><th>Order</th><th>Matchup</th><th>Delivery</th><th>With ${versionX.name}</th><th>With ${versionY.name}</th></tr></thead>
      <tbody>${changed || `<tr><td colspan="5">No changed orders on these seeds.</td></tr>`}</tbody></table></div>`;
}

function switchTab(name) {
  document.querySelectorAll(".tabs button").forEach((b) => b.classList.toggle("active", b.dataset.tab === name));
  document.querySelectorAll(".panel").forEach((p) => p.classList.toggle("active", p.id === `panel-${name}`));
}

function init() {
  fillBotSelect($("bot-a"), params.get("a") ?? "capacitysage-v2");
  fillBotSelect($("bot-b"), params.get("b") ?? "turbobid");
  fillBotSelect($("version-x"), "capacitysage-v1");
  fillBotSelect($("version-y"), "capacitysage-v2");
  if (params.get("seed")) $("seed").value = params.get("seed");
  $("bot-interface-code").textContent = BOT_INTERFACE_EXAMPLE;

  document.querySelectorAll(".tabs button").forEach((b) =>
    b.addEventListener("click", () => switchTab(b.dataset.tab)));
  $("new-duel").addEventListener("click", () => newDuel(0));
  $("bot-a").addEventListener("change", () => newDuel(0));
  $("bot-b").addEventListener("change", () => newDuel(0));
  $("random-seed").addEventListener("click", () => {
    $("seed").value = String(Math.floor(100000 + Math.random() * 900000));
    newDuel(0);
  });
  $("play-pause").addEventListener("click", togglePlaying);
  $("step-forward").addEventListener("click", () => { stopPlaying(); setStep(state.step + 1); });
  $("step-back").addEventListener("click", () => { stopPlaying(); setStep(state.step - 1); });
  $("scrub").addEventListener("input", (e) => { stopPlaying(); setStep(Number(e.target.value)); });
  $("timeline").addEventListener("click", (e) => {
    const step = e.target.dataset?.step;
    if (step) { stopPlaying(); setStep(Number(step)); }
  });
  $("load-replay").addEventListener("click", () => {
    $("seed").value = $("replay-seed-input").value.trim() || "1";
    newDuel(60);
  });
  $("replay-forward").addEventListener("click", () => setStep(state.step + 1));
  $("replay-back").addEventListener("click", () => setStep(state.step - 1));
  $("rerun-leaderboard").addEventListener("click", renderLeaderboard);
  $("run-compare").addEventListener("click", renderCompare);
  $("export-log").addEventListener("click", () => {
    $("log-json").value = exportDuelLogJson(state.log);
    $("import-status").textContent = `Exported seed ${state.log.seed}, hash ${state.log.hash}.`;
  });
  $("import-log").addEventListener("click", () => {
    try {
      const log = importDuelLogJson($("log-json").value);
      state.log = log;
      $("bot-a").value = log.bots[0]; $("bot-b").value = log.bots[1];
      $("seed").value = log.seed; $("replay-seed-input").value = log.seed;
      state.step = 60;
      renderArena();
      switchTab("replay");
      $("import-status").textContent = `Hash verified: ${log.hash}. Loaded into Replay.`;
    } catch (error) {
      $("import-status").textContent = `Import failed: ${error.message}`;
    }
  });

  newDuel(Number(params.get("step") ?? 14));
  renderLeaderboard();
  renderCompare();
  const shot = params.get("shot");
  if (shot) switchTab(shot);
}

init();
