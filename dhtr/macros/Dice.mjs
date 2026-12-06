/**
 * Foundry VTT v14 Probability & Daggerheart Duality Calculator
 * Features custom +/- spinner buttons for Advantage/Disadvantage dice,
 * Difficulty Class, and Flat Modifier.
 */

const { DialogV2 } = foundry.applications.api;

function getDieDistribution(sides) {
    const dist = new Map();
    const p = 1 / sides;
    for (let i = 1; i <= sides; i++) {
        dist.set(i, p);
    }
    return dist;
}

function getNegatedDieDistribution(sides) {
    const dist = new Map();
    const p = 1 / sides;
    for (let i = 1; i <= sides; i++) {
        dist.set(-i, p);
    }
    return dist;
}

function convolve(distA, distB) {
    const result = new Map();
    for (const [valA, probA] of distA.entries()) {
        for (const [valB, probB] of distB.entries()) {
            const sum = valA + valB;
            result.set(sum, (result.get(sum) || 0) + probA * probB);
        }
    }
    return result;
}

function calculateStandardStats(diceCounts, modifier) {
    let dist = new Map([[modifier, 1]]);
    let totalDice = 0;

    for (const [sidesStr, count] of Object.entries(diceCounts)) {
        const sides = Number(sidesStr);
        for (let i = 0; i < count; i++) {
            dist = convolve(dist, getDieDistribution(sides));
            totalDice++;
        }
    }

    let mean = 0;
    let variance = 0;
    let min = Infinity;
    let max = -Infinity;

    for (const [val, prob] of dist.entries()) {
        mean += val * prob;
        if (val < min) min = val;
        if (val > max) max = val;
    }

    for (const [val, prob] of dist.entries()) {
        variance += Math.pow(val - mean, 2) * prob;
    }

    return {
        dist,
        totalDice,
        mean,
        stdDev: Math.sqrt(variance),
        min,
        max
    };
}

function calculateDaggerheartStats({ hopeSides, fearSides, advDice, disDice, modifier, dc }) {
    let deltaDist = new Map([[0, 1]]);

    for (const [sidesStr, count] of Object.entries(advDice)) {
        const sides = Number(sidesStr);
        const dieDist = getDieDistribution(sides);
        for (let i = 0; i < count; i++) {
            deltaDist = convolve(deltaDist, dieDist);
        }
    }

    for (const [sidesStr, count] of Object.entries(disDice)) {
        const sides = Number(sidesStr);
        const negDieDist = getNegatedDieDistribution(sides);
        for (let i = 0; i < count; i++) {
            deltaDist = convolve(deltaDist, negDieDist);
        }
    }

    let crit = 0;
    let successHope = 0;
    let successFear = 0;
    let failHope = 0;
    let failFear = 0;

    let mean = 0;
    let variance = 0;
    const dist = new Map();

    const baseProb = 1 / (hopeSides * fearSides);
    const deltaEntries = Array.from(deltaDist.entries());

    for (let hope = 1; hope <= hopeSides; hope++) {
        for (let fear = 1; fear <= fearSides; fear++) {
            const isCrit = hope === fear;
            const hopeWinsTie = hope > fear;
            const baseSum = hope + fear + modifier;

            for (const [delta, deltaProb] of deltaEntries) {
                const total = baseSum + delta;
                const prob = baseProb * deltaProb;

                dist.set(total, (dist.get(total) || 0) + prob);
                mean += total * prob;

                if (isCrit) {
                    crit += prob;
                } else if (total >= dc) {
                    if (hopeWinsTie) successHope += prob;
                    else successFear += prob;
                } else {
                    if (hopeWinsTie) failHope += prob;
                    else failFear += prob;
                }
            }
        }
    }

    for (const [val, prob] of dist.entries()) {
        variance += Math.pow(val - mean, 2) * prob;
    }

    return {
        mean,
        stdDev: Math.sqrt(variance),
        crit,
        successHope,
        successFear,
        totalSuccess: crit + successHope + successFear,
        failHope,
        failFear,
        totalFail: failHope + failFear,
        dist
    };
}

function buildMiniHistogram(dist, dc = null) {
    const entries = Array.from(dist.entries()).sort((a, b) => a[0] - b[0]);
    if (entries.length <= 1) return "";
    const maxProb = Math.max(...entries.map(([, p]) => p));

    const bars = entries.map(([val, prob]) => {
        const heightPct = Math.max(4, Math.round((prob / maxProb) * 100));
        const isSuccess = dc !== null && val >= dc;
        const color = dc === null ? "#4b8bbe" : (isSuccess ? "#2e8b57" : "#b24c4c");
        const title = `${val}: ${(prob * 100).toFixed(2)}%`;
        return `<div title="${title}" style="flex:1; background:${color}; height:${heightPct}%; min-width:2px; border-radius:2px 2px 0 0;"></div>`;
    }).join("");

    return `
    <div style="margin-top:8px;">
      <div style="display:flex; align-items:flex-end; height:48px; gap:1px; border-bottom:1px solid #666; padding:2px 0;">
        ${bars}
      </div>
      <div style="display:flex; justify-content:space-between; font-size:10px; opacity:0.8; margin-top:2px;">
        <span>Min: ${entries[0][0]}</span>
        <span>Distribution</span>
        <span>Max: ${entries[entries.length - 1][0]}</span>
      </div>
    </div>
  `;
}

const diceTypes = [4, 6, 8, 10, 12, 20, 100];
const dualityDieOptions = [6, 8, 10, 12, 20];
const advDieOptions = [4, 6, 8, 10, 12, 20];

const tabBaseStyle = "flex:1; padding:6px 8px; cursor:pointer; border-radius:4px; border:1px solid #666; font-weight:bold; font-size:12px;";
const tabActiveStyle = `${tabBaseStyle} background:#d97706; color:#fff; border-color:#f59e0b;`;
const tabInactiveStyle = `${tabBaseStyle} background:rgba(0,0,0,0.25); color:inherit;`;

const miniSpinBtn = "width:18px; height:20px; padding:0; line-height:1; cursor:pointer; display:flex; align-items:center; justify-content:center; font-size:11px; font-weight:bold;";
const rowSpinBtn = "width:24px; height:24px; padding:0; line-height:1; cursor:pointer; display:flex; align-items:center; justify-content:center; font-weight:bold;";

const content = `
<div style="display:flex; flex-direction:column; gap:10px; font-size:13px;">
  <!-- Mode Tabs -->
  <div style="display:flex; gap:6px; border-bottom:1px solid rgba(255,255,255,0.15); padding-bottom:8px;">
    <button type="button" class="prob-tab-btn" data-mode="standard" style="${tabActiveStyle}">🎲 Standard Hand</button>
    <button type="button" class="prob-tab-btn" data-mode="daggerheart" style="${tabInactiveStyle}">⚔️ Daggerheart Duality</button>
  </div>

  <!-- Standard Hand Controls -->
  <div id="standard-controls">
    <div style="display:grid; grid-template-columns:repeat(4, 1fr); gap:6px;">
      ${diceTypes.map(d => `
        <div style="display:flex; flex-direction:column; align-items:center; background:rgba(0,0,0,0.2); border:1px solid rgba(255,255,255,0.15); border-radius:6px; padding:6px 4px;">
          <strong style="font-size:12px;">d${d}</strong>
          <div style="display:flex; align-items:center; gap:5px; margin-top:4px;">
            <button type="button" class="dec-die" data-sides="${d}" style="${rowSpinBtn}">-</button>
            <span id="count-d${d}" style="font-weight:bold; min-width:16px; text-align:center; font-size:13px;">0</span>
            <button type="button" class="inc-die" data-sides="${d}" style="${rowSpinBtn}">+</button>
          </div>
        </div>
      `).join("")}
      <div style="display:flex; flex-direction:column; align-items:center; justify-content:center; background:rgba(0,0,0,0.2); border:1px solid rgba(255,255,255,0.15); border-radius:6px; padding:6px 4px;">
        <button type="button" id="clear-hand" style="font-size:11px; padding:4px 8px; cursor:pointer; width:85%; height:85%;">Clear All</button>
      </div>
    </div>
  </div>

  <!-- Daggerheart Controls -->
  <div id="daggerheart-controls" style="display:none; flex-direction:column; gap:8px;">
    <!-- Hope & Fear Die Sizes -->
    <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
      <div style="display:flex; align-items:center; justify-content:space-between; background:rgba(245, 158, 11, 0.12); border:1px solid rgba(245, 158, 11, 0.35); padding:6px 8px; border-radius:6px;">
        <label for="dh-hope-die" style="font-size:12px;"><strong>✨ Hope Die:</strong></label>
        <select id="dh-hope-die" style="width:64px; font-weight:bold; text-align:center;">
          ${dualityDieOptions.map(s => `<option value="${s}" ${s === 12 ? "selected" : ""}>d${s}</option>`).join("")}
        </select>
      </div>
      <div style="display:flex; align-items:center; justify-content:space-between; background:rgba(168, 85, 247, 0.12); border:1px solid rgba(168, 85, 247, 0.35); padding:6px 8px; border-radius:6px;">
        <label for="dh-fear-die" style="font-size:12px;"><strong>💀 Fear Die:</strong></label>
        <select id="dh-fear-die" style="width:64px; font-weight:bold; text-align:center;">
          ${dualityDieOptions.map(s => `<option value="${s}" ${s === 12 ? "selected" : ""}>d${s}</option>`).join("")}
        </select>
      </div>
    </div>

    <!-- Per-Die Advantage & Disadvantage Matrix with Spinners -->
    <div style="background:rgba(0,0,0,0.15); border:1px solid rgba(255,255,255,0.12); padding:8px; border-radius:6px; display:flex; flex-direction:column; gap:5px;">
      <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:2px;">
        <strong style="font-size:12px;">Advantage (+dX) & Disadvantage (-dX) Pool</strong>
        <button type="button" id="dh-clear-adv" style="font-size:10px; padding:2px 6px; cursor:pointer;">Reset Pool</button>
      </div>
      <div style="display:grid; grid-template-columns:repeat(6, 1fr); gap:4px;">
        ${advDieOptions.map(d => `
          <div style="display:flex; flex-direction:column; align-items:center; background:rgba(0,0,0,0.25); border:1px solid rgba(255,255,255,0.12); border-radius:5px; padding:4px 3px; gap:4px;">
            <strong style="font-size:11px; border-bottom:1px solid rgba(255,255,255,0.15); width:100%; text-align:center; padding-bottom:2px;">d${d}</strong>
            
            <!-- +Adv Spinner -->
            <div style="display:flex; flex-direction:column; align-items:center; width:100%; gap:1px;">
              <span style="font-size:9px; color:#4ade80; font-weight:bold;">+Adv</span>
              <div style="display:flex; align-items:center; justify-content:center; gap:2px; width:100%;">
                <button type="button" class="dh-pool-spin" data-type="adv" data-sides="${d}" data-delta="-1" style="${miniSpinBtn}">-</button>
                <input type="number" class="dh-adv-count" data-sides="${d}" value="0" min="0" max="20" step="1" style="width:28px; height:20px; text-align:center; font-size:11px; font-weight:bold; padding:0;" />
                <button type="button" class="dh-pool-spin" data-type="adv" data-sides="${d}" data-delta="1" style="${miniSpinBtn}">+</button>
              </div>
            </div>

            <!-- -Dis Spinner -->
            <div style="display:flex; flex-direction:column; align-items:center; width:100%; gap:1px;">
              <span style="font-size:9px; color:#f87171; font-weight:bold;">-Dis</span>
              <div style="display:flex; align-items:center; justify-content:center; gap:2px; width:100%;">
                <button type="button" class="dh-pool-spin" data-type="dis" data-sides="${d}" data-delta="-1" style="${miniSpinBtn}">-</button>
                <input type="number" class="dh-dis-count" data-sides="${d}" value="0" min="0" max="20" step="1" style="width:28px; height:20px; text-align:center; font-size:11px; font-weight:bold; padding:0;" />
                <button type="button" class="dh-pool-spin" data-type="dis" data-sides="${d}" data-delta="1" style="${miniSpinBtn}">+</button>
              </div>
            </div>
          </div>
        `).join("")}
      </div>
    </div>

    <!-- Difficulty Class with Spinner -->
    <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; background:rgba(0,0,0,0.15); padding:6px 10px; border-radius:6px;">
      <label for="dh-dc"><strong>Difficulty Class (DC):</strong></label>
      <div style="display:flex; align-items:center; gap:4px;">
        <button type="button" id="dc-dec" style="${rowSpinBtn}">-</button>
        <input type="number" id="dh-dc" name="dc" value="14" step="1" style="width:52px; height:24px; text-align:center; font-weight:bold; padding:0;" />
        <button type="button" id="dc-inc" style="${rowSpinBtn}">+</button>
      </div>
    </div>
  </div>

  <!-- Shared Modifier with Spinner -->
  <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; background:rgba(0,0,0,0.15); padding:6px 10px; border-radius:6px;">
    <label for="roll-mod"><strong>Flat Modifier (+/-):</strong></label>
    <div style="display:flex; align-items:center; gap:4px;">
      <button type="button" id="mod-dec" style="${rowSpinBtn}">-</button>
      <input type="number" id="roll-mod" name="modifier" value="0" step="1" style="width:52px; height:24px; text-align:center; font-weight:bold; padding:0;" />
      <button type="button" id="mod-inc" style="${rowSpinBtn}">+</button>
    </div>
  </div>

  <!-- Live Calculation Preview -->
  <div id="live-preview" style="background:rgba(0,0,0,0.25); border:1px solid rgba(255,255,255,0.2); border-radius:6px; padding:10px;"></div>
</div>
`;

const state = {
    mode: "standard",
    dice: { 4: 0, 6: 2, 8: 0, 10: 0, 12: 0, 20: 0, 100: 0 },
    modifier: 0,
    dc: 14,
    hopeSides: 12,
    fearSides: 12,
    advDice: { 4: 0, 6: 0, 8: 0, 10: 0, 12: 0, 20: 0 },
    disDice: { 4: 0, 6: 0, 8: 0, 10: 0, 12: 0, 20: 0 }
};

function getDaggerheartFormulaLabel() {
    let parts = [`1d${state.hopeSides}[Hope] + 1d${state.fearSides}[Fear]`];

    for (const sides of advDieOptions) {
        const count = state.advDice[sides] || 0;
        if (count > 0) parts.push(`+ ${count}d${sides}[Adv]`);
    }
    for (const sides of advDieOptions) {
        const count = state.disDice[sides] || 0;
        if (count > 0) parts.push(`- ${count}d${sides}[Dis]`);
    }

    if (state.modifier > 0) parts.push(`+ ${state.modifier}`);
    else if (state.modifier < 0) parts.push(`- ${Math.abs(state.modifier)}`);
    return parts.join(" ");
}

function getDaggerheartShortFormula() {
    let parts = [`d${state.hopeSides}+d${state.fearSides}`];

    for (const sides of advDieOptions) {
        const count = state.advDice[sides] || 0;
        if (count > 0) parts.push(`+${count}d${sides}`);
    }
    for (const sides of advDieOptions) {
        const count = state.disDice[sides] || 0;
        if (count > 0) parts.push(`-${count}d${sides}`);
    }

    if (state.modifier > 0) parts.push(`+${state.modifier}`);
    else if (state.modifier < 0) parts.push(`${state.modifier}`);
    return parts.join("");
}

function updatePreview(html) {
    const preview = html.querySelector("#live-preview");
    const statGridStyle = "display:grid; grid-template-columns:1fr 1fr; gap:6px; margin-top:6px;";
    const statBoxStyle = "background:rgba(255,255,255,0.06); padding:6px 8px; border-radius:4px;";
    const statLabelStyle = "font-size:11px; opacity:0.8; display:block;";
    const statValStyle = "font-size:15px; font-weight:bold;";

    if (state.mode === "standard") {
        const stats = calculateStandardStats(state.dice, state.modifier);
        const formulaParts = Object.entries(state.dice)
            .filter(([, count]) => count > 0)
            .map(([sides, count]) => `${count}d${sides}`);
        if (state.modifier !== 0 || formulaParts.length === 0) {
            formulaParts.push(state.modifier >= 0 ? `+${state.modifier}` : `${state.modifier}`);
        }
        const formulaStr = formulaParts.join(" ").replace(/^\+/, "");

        preview.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <strong>Formula: <code>${formulaStr}</code></strong>
        <span style="font-size:11px; opacity:0.8;">Range: ${stats.min} – ${stats.max}</span>
      </div>
      <div style="${statGridStyle}">
        <div style="${statBoxStyle}">
          <span style="${statLabelStyle}">Expected Mean (μ)</span>
          <span style="${statValStyle}">${stats.mean.toFixed(2)}</span>
        </div>
        <div style="${statBoxStyle}">
          <span style="${statLabelStyle}">Std. Deviation (σ)</span>
          <span style="${statValStyle}">${stats.stdDev.toFixed(2)}</span>
        </div>
      </div>
      ${buildMiniHistogram(stats.dist)}
    `;
    } else {
        const dh = calculateDaggerheartStats(state);
        const shortFormula = getDaggerheartShortFormula();
        preview.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap;">
        <strong><code>${shortFormula}</code> vs DC ${state.dc}</strong>
        <span style="font-size:11px; opacity:0.8;">μ: ${dh.mean.toFixed(2)} | σ: ${dh.stdDev.toFixed(2)}</span>
      </div>
      <div style="${statGridStyle}">
        <div style="${statBoxStyle} border-left:3px solid #2e8b57;">
          <span style="${statLabelStyle}">Total Success (incl. Crit)</span>
          <span style="${statValStyle}">${(dh.totalSuccess * 100).toFixed(2)}%</span>
        </div>
        <div style="${statBoxStyle} border-left:3px solid #f59e0b;">
          <span style="${statLabelStyle}">Critical Success (Doubles)</span>
          <span style="${statValStyle}">${(dh.crit * 100).toFixed(2)}%</span>
        </div>
        <div style="${statBoxStyle}">
          <span style="${statLabelStyle}">Success w/ Hope</span>
          <span style="${statValStyle}">${(dh.successHope * 100).toFixed(2)}%</span>
        </div>
        <div style="${statBoxStyle}">
          <span style="${statLabelStyle}">Success w/ Fear</span>
          <span style="${statValStyle}">${(dh.successFear * 100).toFixed(2)}%</span>
        </div>
      </div>
      ${buildMiniHistogram(dh.dist, state.dc)}
    `;
    }
}

await DialogV2.wait({
    window: {
        title: "Probability & Daggerheart Duality Calculator",
        icon: "fa-solid fa-dice-d20"
    },
    position: { width: 520 },
    content,
    render: (event, dialog) => {
        const html = dialog.element;

        for (const d of diceTypes) {
            html.querySelector(`#count-d${d}`).textContent = state.dice[d];
        }

        // Mode tabs
        html.querySelectorAll(".prob-tab-btn").forEach(btn => {
            btn.addEventListener("click", () => {
                state.mode = btn.dataset.mode;
                html.querySelectorAll(".prob-tab-btn").forEach(b => {
                    b.style.cssText = b.dataset.mode === state.mode ? tabActiveStyle : tabInactiveStyle;
                });

                html.querySelector("#standard-controls").style.display = state.mode === "standard" ? "block" : "none";
                html.querySelector("#daggerheart-controls").style.display = state.mode === "daggerheart" ? "flex" : "none";
                updatePreview(html);
            });
        });

        // Standard dice counters
        html.querySelectorAll(".inc-die").forEach(btn => {
            btn.addEventListener("click", () => {
                const s = btn.dataset.sides;
                state.dice[s] = Math.min(30, state.dice[s] + 1);
                html.querySelector(`#count-d${s}`).textContent = state.dice[s];
                updatePreview(html);
            });
        });

        html.querySelectorAll(".dec-die").forEach(btn => {
            btn.addEventListener("click", () => {
                const s = btn.dataset.sides;
                state.dice[s] = Math.max(0, state.dice[s] - 1);
                html.querySelector(`#count-d${s}`).textContent = state.dice[s];
                updatePreview(html);
            });
        });

        html.querySelector("#clear-hand").addEventListener("click", () => {
            for (const d of diceTypes) {
                state.dice[d] = 0;
                html.querySelector(`#count-d${d}`).textContent = "0";
            }
            updatePreview(html);
        });

        // Daggerheart Hope / Fear die sizes
        html.querySelector("#dh-hope-die").addEventListener("change", (e) => {
            state.hopeSides = parseInt(e.target.value, 10) || 12;
            updatePreview(html);
        });

        html.querySelector("#dh-fear-die").addEventListener("change", (e) => {
            state.fearSides = parseInt(e.target.value, 10) || 12;
            updatePreview(html);
        });

        // Per-die Advantage / Disadvantage Spinners
        html.querySelectorAll(".dh-pool-spin").forEach(btn => {
            btn.addEventListener("click", () => {
                const type = btn.dataset.type; // "adv" or "dis"
                const sides = btn.dataset.sides;
                const delta = parseInt(btn.dataset.delta, 10);
                const targetMap = type === "adv" ? state.advDice : state.disDice;
                const inputSelector = type === "adv" ? `.dh-adv-count[data-sides="${sides}"]` : `.dh-dis-count[data-sides="${sides}"]`;

                const nextVal = Math.max(0, Math.min(20, (targetMap[sides] || 0) + delta));
                targetMap[sides] = nextVal;
                html.querySelector(inputSelector).value = nextVal;
                updatePreview(html);
            });
        });

        // Direct input for Advantage / Disadvantage counts
        html.querySelectorAll(".dh-adv-count").forEach(input => {
            input.addEventListener("input", (e) => {
                const s = e.target.dataset.sides;
                const val = Math.max(0, Math.min(20, parseInt(e.target.value, 10) || 0));
                state.advDice[s] = val;
                updatePreview(html);
            });
        });

        html.querySelectorAll(".dh-dis-count").forEach(input => {
            input.addEventListener("input", (e) => {
                const s = e.target.dataset.sides;
                const val = Math.max(0, Math.min(20, parseInt(e.target.value, 10) || 0));
                state.disDice[s] = val;
                updatePreview(html);
            });
        });

        // Reset Advantage / Disadvantage pool
        html.querySelector("#dh-clear-adv").addEventListener("click", () => {
            for (const d of advDieOptions) {
                state.advDice[d] = 0;
                state.disDice[d] = 0;
            }
            html.querySelectorAll(".dh-adv-count, .dh-dis-count").forEach(inp => {
                inp.value = 0;
            });
            updatePreview(html);
        });

        // DC Input & Spinners
        const dcInput = html.querySelector("#dh-dc");
        dcInput.addEventListener("input", (e) => {
            state.dc = parseInt(e.target.value, 10) || 0;
            updatePreview(html);
        });
        html.querySelector("#dc-dec").addEventListener("click", () => {
            state.dc -= 1;
            dcInput.value = state.dc;
            updatePreview(html);
        });
        html.querySelector("#dc-inc").addEventListener("click", () => {
            state.dc += 1;
            dcInput.value = state.dc;
            updatePreview(html);
        });

        // Modifier Input & Spinners
        const modInput = html.querySelector("#roll-mod");
        modInput.addEventListener("input", (e) => {
            state.modifier = parseInt(e.target.value, 10) || 0;
            updatePreview(html);
        });
        html.querySelector("#mod-dec").addEventListener("click", () => {
            state.modifier -= 1;
            modInput.value = state.modifier;
            updatePreview(html);
        });
        html.querySelector("#mod-inc").addEventListener("click", () => {
            state.modifier += 1;
            modInput.value = state.modifier;
            updatePreview(html);
        });

        updatePreview(html);
    },
    buttons: [
        {
            action: "post",
            label: "Post Stats to Chat",
            icon: "fa-solid fa-comment-dots",
            callback: async () => {
                if (state.mode === "standard") {
                    const stats = calculateStandardStats(state.dice, state.modifier);
                    const parts = Object.entries(state.dice).filter(([, c]) => c > 0).map(([s, c]) => `${c}d${s}`);
                    if (state.modifier !== 0 || parts.length === 0) parts.push(`${state.modifier >= 0 ? "+" : ""}${state.modifier}`);
                    const formula = parts.join(" + ").replace("+ -", "- ");

                    await ChatMessage.create({
                        content: `
              <div>
                <h3>🎲 Probability Analysis: <code>${formula}</code></h3>
                <ul>
                  <li><strong>Expected Mean (μ):</strong> ${stats.mean.toFixed(2)}</li>
                  <li><strong>Standard Deviation (σ):</strong> ${stats.stdDev.toFixed(2)}</li>
                  <li><strong>Range:</strong> ${stats.min} to ${stats.max}</li>
                </ul>
                ${buildMiniHistogram(stats.dist)}
              </div>
            `
                    });
                } else {
                    const dh = calculateDaggerheartStats(state);
                    const shortFormula = getDaggerheartShortFormula();
                    await ChatMessage.create({
                        content: `
              <div>
                <h3>⚔️ Daggerheart Duality Odds (<code>${shortFormula}</code> vs DC ${state.dc})</h3>
                <ul>
                  <li><strong>Total Success:</strong> ${(dh.totalSuccess * 100).toFixed(2)}%</li>
                  <li><strong>Critical Success (Hope = Fear):</strong> ${(dh.crit * 100).toFixed(2)}%</li>
                  <li><strong>Success with Hope:</strong> ${(dh.successHope * 100).toFixed(2)}%</li>
                  <li><strong>Success with Fear:</strong> ${(dh.successFear * 100).toFixed(2)}%</li>
                  <li><strong>Mean (μ) / Std. Dev (σ):</strong> ${dh.mean.toFixed(2)} / ${dh.stdDev.toFixed(2)}</li>
                </ul>
                ${buildMiniHistogram(dh.dist, state.dc)}
              </div>
            `
                    });
                }
            }
        },
        {
            action: "roll",
            label: "Roll Hand Now",
            icon: "fa-solid fa-dice",
            default: true,
            callback: async () => {
                if (state.mode === "standard") {
                    const parts = Object.entries(state.dice).filter(([, c]) => c > 0).map(([s, c]) => `${c}d${s}`);
                    if (parts.length === 0) parts.push("0");
                    if (state.modifier !== 0) parts.push(`${state.modifier}`);
                    const formula = parts.join(" + ").replace("+ -", "- ");
                    const roll = await new Roll(formula).evaluate();
                    await roll.toMessage({ flavor: `Standard Hand Roll (${formula})` });
                } else {
                    const rollFormula = getDaggerheartFormulaLabel();
                    const roll = await new Roll(rollFormula).evaluate();
                    const hope = roll.dice[0].total;
                    const fear = roll.dice[1].total;

                    const advSummary = [];
                    for (const sides of advDieOptions) {
                        if (state.advDice[sides] > 0) advSummary.push(`+${state.advDice[sides]}d${sides}`);
                        if (state.disDice[sides] > 0) advSummary.push(`-${state.disDice[sides]}d${sides}`);
                    }
                    const poolDetail = advSummary.length ? ` | Pool: <b>${advSummary.join(", ")}</b>` : "";

                    let outcome = "";
                    if (hope === fear) {
                        outcome = `<strong style="color:#d97706;">CRITICAL SUCCESS!</strong> (Gain 1 Hope, clear 1 Stress)`;
                    } else if (roll.total >= state.dc) {
                        outcome = hope > fear
                            ? `<strong style="color:#2e8b57;">Success with Hope!</strong> (Gain 1 Hope)`
                            : `<strong style="color:#b45309;">Success with Fear!</strong> (GM gains 1 Fear)`;
                    } else {
                        outcome = hope > fear
                            ? `<strong style="color:#b24c4c;">Failure with Hope</strong> (Gain 1 Hope)`
                            : `<strong style="color:#7f1d1d;">Failure with Fear</strong> (GM gains 1 Fear)`;
                    }

                    await roll.toMessage({
                        flavor: `⚔️ <strong>Daggerheart Duality Roll</strong> vs DC ${state.dc}<br>Hope (d${state.hopeSides}): <b>${hope}</b> | Fear (d${state.fearSides}): <b>${fear}</b>${poolDetail}<br>${outcome}`
                    });
                }
            }
        }
    ],
    rejectClose: false
});