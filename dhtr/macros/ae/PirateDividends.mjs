/**
 * Pirate Prize Shares – Foundry VTT v14 macro (Daggerheart)
 *
 * Changes:
 *  - Payouts are computed per head in integer half-shares, so what is shown,
 *    reported and deducted is always exactly the sum of what each head gets.
 *  - Deduct re-reads the LIVE treasury at click time (no stale numbers).
 *  - Treasury display refreshes when the party actor changes (updateActor hook).
 *  - Non-owners cannot deduct or save (buttons disabled).
 *  - Unknown share values get their own "Custom" option instead of being overwritten.
 *  - ChatMessage uses `author` instead of the removed `user` key.
 *  - Crew rows are drag-and-drop sortable via a dedicated grip handle.
 *  - "Deduct from Treasury" stays disabled until the report is sent to chat, and
 *    resets if any value, roster entry, order, or live treasury changes beforehand.
 *  - Posts a short vamp-style confirmation message to chat upon deduction.
 * 
 * suggested icon: icons/commodities/currency/coins-assorted-mix-copper.webp
 */

const CONFIG = {
  partyActorId: "DOl49XRf3tImaEW9",
  flagScope: "world",
  flagKey: "piratePrizeCrew",
  rates: {
    chests: 1000,
    bags: 100,
    handfuls: 10,
    coins: 1
  },
  defaultCrew: [
    { name: "Captain", station: "Command (3)", shares: 3, count: 1, active: true },
    { name: "First Mate", station: "Command (3)", shares: 3, count: 1, active: true },
    { name: "Quartermaster", station: "Command (3)", shares: 3, count: 1, active: true },
    { name: "Wayfinder", station: "Senior Officer (2)", shares: 2, count: 1, active: true },
    { name: "Boatswain", station: "Senior Officer (2)", shares: 2, count: 1, active: true },
    { name: "Master Gunner", station: "Senior Officer (2)", shares: 2, count: 1, active: true },
    { name: "Ranked Officers", station: "Ranked Officer (1.5)", shares: 1.5, count: 2, active: true },
    { name: "Unranked Crew", station: "Unranked Crew (1)", shares: 1, count: 12, active: true }
  ]
};

const STATION_OPTIONS = [
  { label: "Command (3)", shares: 3 },
  { label: "Senior Officer (2)", shares: 2 },
  { label: "Ranked Officer (1.5)", shares: 1.5 },
  { label: "Unranked Crew (1)", shares: 1 }
];

// --- Conversion Helpers (1:10 per step) ---

function goldToCoins(gold) {
  if (!gold) return 0;
  return (
    (Number(gold.chests) || 0) * CONFIG.rates.chests +
    (Number(gold.bags) || 0) * CONFIG.rates.bags +
    (Number(gold.handfuls) || 0) * CONFIG.rates.handfuls +
    (Number(gold.coins) || 0) * CONFIG.rates.coins
  );
}

function coinsToGold(totalCoins) {
  let rem = Math.max(0, Math.floor(totalCoins));
  const chests = Math.floor(rem / CONFIG.rates.chests);
  rem %= CONFIG.rates.chests;
  const bags = Math.floor(rem / CONFIG.rates.bags);
  rem %= CONFIG.rates.bags;
  const handfuls = Math.floor(rem / CONFIG.rates.handfuls);
  const coins = rem % CONFIG.rates.handfuls;
  return { chests, bags, handfuls, coins };
}

function formatGold(goldObj) {
  const parts = [];
  if (goldObj.chests) parts.push(`${goldObj.chests} Chest${goldObj.chests !== 1 ? "s" : ""}`);
  if (goldObj.bags) parts.push(`${goldObj.bags} Bag${goldObj.bags !== 1 ? "s" : ""}`);
  if (goldObj.handfuls) parts.push(`${goldObj.handfuls} Handful${goldObj.handfuls !== 1 ? "s" : ""}`);
  if (goldObj.coins || parts.length === 0) parts.push(`${goldObj.coins} Coin${goldObj.coins !== 1 ? "s" : ""}`);
  return parts.join(", ");
}

function formatGoldShort(goldObj) {
  return `${Number(goldObj?.chests) || 0}C · ${Number(goldObj?.bags) || 0}B · ${Number(goldObj?.handfuls) || 0}H · ${Number(goldObj?.coins) || 0}c`;
}

function formatCoins(totalCoins) {
  return formatGold(coinsToGold(totalCoins));
}

// --- Payout math ---------------------------------------------------------
// Works in half-shares (1.5 -> 3) so everything stays an integer.
// Each head gets floor(payout * ownHalfShares / totalHalfShares); the amount
// actually paid is the sum of those per-head amounts, and whatever cannot be
// divided stays in the treasury.

function computePayout(crew, payoutCoins) {
  const active = crew.filter((m) => m.active && Number(m.count) > 0);
  const half = (m) => Math.round(Number(m.shares) * 2);
  const totalHalf = active.reduce((sum, m) => sum + half(m) * Number(m.count), 0);

  if (totalHalf <= 0) {
    return { perHead: new Map(), paid: 0, remainder: payoutCoins, totalShares: 0, oneShareCoins: 0 };
  }

  const perHead = new Map(
    active.map((m) => [m, Math.floor((payoutCoins * half(m)) / totalHalf)])
  );
  const paid = active.reduce((sum, m) => sum + perHead.get(m) * Number(m.count), 0);

  return {
    perHead,
    paid,
    remainder: payoutCoins - paid,
    totalShares: totalHalf / 2,
    oneShareCoins: Math.floor((payoutCoins * 2) / totalHalf) // informational only
  };
}

// --- Main Execution ---

(async () => {
  const { DialogV2 } = foundry.applications.api;

  const party = game.actors.get(CONFIG.partyActorId);
  if (!party) {
    ui.notifications.error(`Party Actor (${CONFIG.partyActorId}) not found.`);
    return;
  }

  const canEdit = party.isOwner || game.user.isGM;
  if (!canEdit) {
    ui.notifications.warn("You need Owner permissions on the Party Actor to deduct dividends or save the roster. You can still preview payouts.");
  }

  let crew = foundry.utils.deepClone(party.getFlag(CONFIG.flagScope, CONFIG.flagKey));
  if (!Array.isArray(crew) || crew.length === 0) {
    crew = foundry.utils.deepClone(CONFIG.defaultCrew);
    if (canEdit) {
      await party.setFlag(CONFIG.flagScope, CONFIG.flagKey, crew);
    }
  }
  // Normalise loaded data
  crew.forEach((m) => {
    m.shares = Number(m.shares) || 0;
    m.count = Math.max(0, parseInt(m.count) || 0);
    m.active = !!m.active;
    m.name = String(m.name ?? "");
  });

  let payoutCoins = 0;
  let reportSentForCurrentState = false;

  /** Fresh calculation from the LIVE treasury and the current roster. */
  const snapshot = () => {
    const treasuryCoins = goldToCoins(party.system?.gold);
    const calc = computePayout(crew, payoutCoins);
    return {
      ...calc,
      payoutCoins,
      treasuryCoins,
      remainingTreasuryCoins: treasuryCoins - calc.paid
    };
  };

  const renderRosterRows = () => {
    return crew
      .map((member, idx) => {
        const known = STATION_OPTIONS.some((opt) => opt.shares === Number(member.shares));
        const optionsHtml =
          STATION_OPTIONS.map(
            (opt) =>
              `<option value="${opt.shares}" ${Number(member.shares) === opt.shares ? "selected" : ""}>${opt.label}</option>`
          ).join("") +
          (known
            ? ""
            : `<option value="${member.shares}" selected>Custom (${member.shares})</option>`);

        return `
        <tr data-index="${idx}" style="border-bottom: 1px solid rgba(122,121,113,0.3); transition: opacity 0.12s;">
          <td class="crew-drag-handle" title="Drag to reorder" style="text-align:center; padding:2px; cursor:grab; opacity:0.65; user-select:none;">
            <i class="fas fa-grip-vertical"></i>
          </td>
          <td style="text-align:center; padding:2px;">
            <input type="checkbox" class="crew-active" ${member.active ? "checked" : ""} title="Include in payout" style="margin:0;"/>
          </td>
          <td style="padding:2px;">
            <input type="text" class="crew-name" value="${foundry.utils.escapeHTML(member.name)}" style="width:100%; height:24px; padding:0 5px; font-size:12px;"/>
          </td>
          <td style="padding:2px;">
            <select class="crew-station" style="width:100%; height:24px; padding:0 4px; font-size:12px;">
              ${optionsHtml}
            </select>
          </td>
          <td style="text-align:center; padding:2px;">
            <input type="number" class="crew-count" value="${member.count}" min="0" step="1" style="width:54px; height:24px; padding:0 2px; text-align:center; font-size:12px;"/>
          </td>
          <td class="crew-row-shares" style="text-align:right; font-weight:bold; padding:2px 6px 2px 2px;">
            ${member.active ? member.shares * member.count : 0}
          </td>
          <td class="crew-row-payout" style="text-align:right; padding:2px 6px 2px 2px; font-size:11.5px; white-space:nowrap;">
            —
          </td>
          <td style="text-align:center; padding:2px;">
            <button type="button" class="crew-delete" data-index="${idx}" title="Remove" style="width:24px; height:24px; min-height:24px; padding:0; display:inline-flex; align-items:center; justify-content:center;">
              <i class="fas fa-trash"></i>
            </button>
          </td>
        </tr>`;
      })
      .join("");
  };

  const initialGold = party.system?.gold ?? { chests: 0, bags: 0, handfuls: 0, coins: 0 };
  const initialTreasuryCoins = goldToCoins(initialGold);

  const tierLabelStyle = "display:flex; flex-direction:column; align-items:center; font-size:10px; font-weight:bold; line-height:1.1; margin:0;";
  const tierInputStyle = "width:56px; height:24px; padding:0 3px; text-align:center; font-weight:bold; font-size:12px; margin-top:2px;";
  const pctBtnStyle = "flex:1; height:22px; min-height:22px; line-height:1; font-size:11px; padding:0 6px; margin:0;";

  const content = `
  <div style="font-size:12.5px; display:flex; flex-direction:column; gap:6px; height:100%;">

    <!-- Compact Top Bar: Row 1 (Treasury + Payout Inputs) & Row 2 (Percentage Strip) -->
    <div style="background:rgba(0,0,0,0.12); border:1px solid var(--color-border-light-primary, #7a7971); border-radius:4px; padding:6px 8px; flex-shrink:0;">

      <!-- Row 1 -->
      <div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
        <div style="display:flex; flex-direction:column; line-height:1.2; min-width:140px;">
          <span style="font-size:10px; text-transform:uppercase; opacity:0.75; font-weight:bold;">Party Treasury</span>
          <span id="dh-treasury-display" style="font-weight:bold; font-size:12.5px; white-space:nowrap;">${initialTreasuryCoins.toLocaleString()} Coins</span>
          <span id="dh-treasury-tiers" style="font-size:10.5px; opacity:0.8; white-space:nowrap;">${formatGoldShort(initialGold)}</span>
        </div>

        <div style="display:flex; align-items:center; gap:6px;">
          <label style="${tierLabelStyle}" title="Payout Chests (1 Chest = 1,000 Coins)">
            <span>Pay Chests</span>
            <input type="number" id="pay-chests" min="0" value="0" style="${tierInputStyle}"/>
          </label>
          <label style="${tierLabelStyle}" title="Payout Bags (1 Bag = 100 Coins)">
            <span>Pay Bags</span>
            <input type="number" id="pay-bags" min="0" value="0" style="${tierInputStyle}"/>
          </label>
          <label style="${tierLabelStyle}" title="Payout Handfuls (1 Handful = 10 Coins)">
            <span>Pay Handfuls</span>
            <input type="number" id="pay-handfuls" min="0" value="0" style="${tierInputStyle}"/>
          </label>
          <label style="${tierLabelStyle}" title="Payout Coins (1 Coin)">
            <span>Pay Coins</span>
            <input type="number" id="pay-coins" min="0" value="0" style="${tierInputStyle}"/>
          </label>
          <label style="${tierLabelStyle} border-left:1px solid rgba(122,121,113,0.5); padding-left:8px; margin-left:2px;" title="Total payout converted to base Coins">
            <span>Total Payout</span>
            <input type="number" id="pay-total-coins" min="0" value="0" style="${tierInputStyle} width:78px;"/>
          </label>
        </div>
      </div>

      <!-- Row 2: Quick Percentages -->
      <div style="display:flex; align-items:center; gap:5px; margin-top:6px; padding-top:5px; border-top:1px solid rgba(122,121,113,0.35);">
        <span style="font-size:11px; font-weight:bold; opacity:0.8; margin-right:4px; white-space:nowrap;">Quick Payout:</span>
        <button type="button" class="dh-pct-btn" data-pct="0.25" style="${pctBtnStyle}">25%</button>
        <button type="button" class="dh-pct-btn" data-pct="0.50" style="${pctBtnStyle}">50%</button>
        <button type="button" class="dh-pct-btn" data-pct="0.75" style="${pctBtnStyle}">75%</button>
        <button type="button" class="dh-pct-btn" data-pct="1.00" style="${pctBtnStyle}">100%</button>
        <button type="button" class="dh-pct-btn" data-pct="0" style="${pctBtnStyle} flex:0.7;">Clear</button>
      </div>
    </div>

    <!-- Main Space: Expanding Crew Roster -->
    <div style="background:rgba(0,0,0,0.12); border:1px solid var(--color-border-light-primary, #7a7971); border-radius:4px; padding:6px 8px; flex:1 1 auto; display:flex; flex-direction:column; min-height:280px; overflow:hidden;">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px; flex-shrink:0;">
        <strong>Crew & Prize Shares</strong>
        <div style="display:flex; gap:5px;">
          <button type="button" id="dh-add-row" style="width:auto; height:22px; min-height:22px; line-height:1; font-size:11px; padding:0 8px; margin:0;">
            <i class="fas fa-plus"></i> Add Entry
          </button>
          <button type="button" id="dh-save-flags" style="width:auto; height:22px; min-height:22px; line-height:1; font-size:11px; padding:0 8px; margin:0;">
            <i class="fas fa-save"></i> Save Roster
          </button>
        </div>
      </div>

      <div style="flex:1 1 auto; overflow-y:auto; border-top:1px solid rgba(122,121,113,0.5);">
        <table style="width:100%; border-collapse:collapse; margin:0;">
          <thead>
            <tr style="border-bottom:1px solid rgba(122,121,113,0.6); font-size:11px;">
              <th style="width:22px; padding:4px 2px;" title="Drag to reorder"></th>
              <th style="width:30px; text-align:center; padding:4px 2px;" title="Present / Paid">Pay</th>
              <th style="text-align:left; padding:4px 2px;">Name / Group</th>
              <th style="width:165px; text-align:left; padding:4px 2px;">Station</th>
              <th style="width:58px; text-align:center; padding:4px 2px;">Qty</th>
              <th style="width:50px; text-align:right; padding:4px 6px 4px 2px;">Shares</th>
              <th style="width:160px; text-align:right; padding:4px 6px 4px 2px;">Each Gets</th>
              <th style="width:28px; padding:4px 2px;"></th>
            </tr>
          </thead>
          <tbody id="dh-crew-tbody">
            ${renderRosterRows()}
          </tbody>
        </table>
      </div>
    </div>

    <!-- Compact Live Preview -->
    <div style="background:rgba(0,0,0,0.12); border:1px solid var(--color-border-light-primary, #7a7971); border-radius:4px; padding:6px 8px; flex-shrink:0;">
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:2px 12px; font-size:12px;">
        <div><strong>Active Shares:</strong> <span id="prev-total-shares">0</span></div>
        <div><strong>1 Share ≈</strong> <span id="prev-one-share">0 Coins</span></div>
        <div><strong>Total Paid:</strong> <span id="prev-total-paid">0 Coins</span></div>
        <div><strong>Remaining:</strong> <span id="prev-remaining-treasury"></span></div>
      </div>
      <div id="prev-remainder" style="font-size:11px; opacity:0.8; margin-top:2px;"></div>
      <div id="prev-status-msg" style="font-size:11.5px; margin-top:2px;"></div>
    </div>

    <!-- Action Buttons -->
    <div style="display:flex; gap:8px; flex-shrink:0;">
      <button type="button" id="dh-btn-chat" style="flex:1; height:30px; font-weight:bold; margin:0;">
        <i class="fas fa-comment-alt"></i> Send Report to Chat
      </button>
      <button type="button" id="dh-btn-deduct" disabled style="flex:1; height:30px; font-weight:bold; margin:0; opacity:0.5;">
        <i class="fas fa-coins"></i> Deduct from Treasury
      </button>
    </div>
  </div>
  `;

  function setInputsFromCoins(root, coins) {
    payoutCoins = Math.max(0, Math.floor(coins));
    const breakdown = coinsToGold(payoutCoins);
    root.querySelector("#pay-chests").value = breakdown.chests;
    root.querySelector("#pay-bags").value = breakdown.bags;
    root.querySelector("#pay-handfuls").value = breakdown.handfuls;
    root.querySelector("#pay-coins").value = breakdown.coins;
    root.querySelector("#pay-total-coins").value = payoutCoins;
  }

  function updateCalculations(root) {
    if (!root) return;
    const currentGold = party.system?.gold ?? { chests: 0, bags: 0, handfuls: 0, coins: 0 };
    const snap = snapshot();

    const treasuryEl = root.querySelector("#dh-treasury-display");
    const treasuryTiersEl = root.querySelector("#dh-treasury-tiers");
    if (treasuryEl) {
      treasuryEl.textContent = `${snap.treasuryCoins.toLocaleString()} Coins`;
      treasuryEl.title = formatGold(currentGold);
    }
    if (treasuryTiersEl) treasuryTiersEl.textContent = formatGoldShort(currentGold);

    root.querySelectorAll("#dh-crew-tbody tr").forEach((row) => {
      const m = crew[Number(row.dataset.index)];
      if (!m) return;
      const rowShares = m.active ? Number(m.shares) * Number(m.count) : 0;
      const each = snap.perHead.get(m);
      row.querySelector(".crew-row-shares").textContent = rowShares;
      row.querySelector(".crew-row-payout").textContent =
        each !== undefined ? `${formatCoins(each)} (${each}c)` : "—";
    });

    root.querySelector("#prev-total-shares").textContent = snap.totalShares;
    root.querySelector("#prev-one-share").textContent = `${formatCoins(snap.oneShareCoins)} (${snap.oneShareCoins}c)`;
    root.querySelector("#prev-total-paid").textContent = `${formatCoins(snap.paid)} (${snap.paid.toLocaleString()}c)`;
    root.querySelector("#prev-remainder").textContent =
      snap.remainder > 0 && snap.paid > 0
        ? `Note: ${snap.remainder}c cannot be divided evenly and stays in the treasury.`
        : "";

    const remainingEl = root.querySelector("#prev-remaining-treasury");
    const statusEl = root.querySelector("#prev-status-msg");
    const deductBtn = root.querySelector("#dh-btn-deduct");

    let isValidPayout = false;

    if (snap.remainingTreasuryCoins < 0) {
      remainingEl.innerHTML = `<span style="color:#ef5350; font-weight:bold;">Insufficient Funds!</span>`;
      statusEl.innerHTML = `<span style="color:#ef5350; font-weight:bold;">Payout exceeds treasury by ${formatCoins(Math.abs(snap.remainingTreasuryCoins))}.</span>`;
    } else if (snap.paid <= 0) {
      remainingEl.textContent = `${snap.treasuryCoins.toLocaleString()}c`;
      statusEl.innerHTML = `<span style="opacity:0.8;">Select a payout amount large enough to award at least 1 coin per share.</span>`;
    } else {
      remainingEl.innerHTML = `<span style="color:#66bb6a; font-weight:bold;">${formatCoins(snap.remainingTreasuryCoins)} (${snap.remainingTreasuryCoins.toLocaleString()}c)</span>`;
      if (!reportSentForCurrentState && canEdit) {
        statusEl.innerHTML = `<span style="opacity:0.8;">Send the dividend report to chat before deducting from the treasury.</span>`;
      } else {
        statusEl.innerHTML = "";
      }
      isValidPayout = true;
    }

    const canDeduct = canEdit && isValidPayout && reportSentForCurrentState;
    deductBtn.disabled = !canDeduct;
    deductBtn.style.opacity = canDeduct ? "1" : "0.5";

    if (!canEdit) {
      deductBtn.title = "Owner permission on the Party Actor required.";
    } else if (!isValidPayout) {
      deductBtn.title = "Enter a valid payout amount first.";
    } else if (!reportSentForCurrentState) {
      deductBtn.title = "Send the report to chat first (resets if anything changes).";
    } else {
      deductBtn.title = "Deduct this payout from the Party Treasury.";
    }
  }

  function invalidateReportAndUpdate(root) {
    reportSentForCurrentState = false;
    updateCalculations(root);
  }

  function rebuildTable(root) {
    root.querySelector("#dh-crew-tbody").innerHTML = renderRosterRows();
    invalidateReportAndUpdate(root);
  }

  const dialog = new DialogV2({
    window: {
      title: `Pirate Prize Shares — ${party.name}`,
      icon: "fas fa-skull-crossbones",
      resizable: true
    },
    position: {
      width: 780,
      height: 680
    },
    content,
    buttons: [
      {
        action: "close",
        label: "Close",
        icon: "fas fa-times"
      }
    ]
  });

  // Keep the treasury display live while the dialog is open; reset report state if treasury shifts.
  const hookId = Hooks.on("updateActor", (actor) => {
    if (actor.id !== party.id) return;
    invalidateReportAndUpdate(dialog.element);
  });
  dialog.addEventListener("close", () => Hooks.off("updateActor", hookId));

  // Bind listeners via ApplicationV2's native "render" event
  dialog.addEventListener("render", () => {
    const root = dialog.element;
    if (!root) return;

    const saveBtn = root.querySelector("#dh-save-flags");
    if (!canEdit && saveBtn) {
      saveBtn.disabled = true;
      saveBtn.style.opacity = "0.5";
      saveBtn.title = "Owner permission on the Party Actor required.";
    }

    updateCalculations(root);

    // Tier inputs -> update total coins
    ["#pay-chests", "#pay-bags", "#pay-handfuls", "#pay-coins"].forEach((selector) => {
      root.querySelector(selector)?.addEventListener("input", () => {
        payoutCoins = goldToCoins({
          chests: Math.max(0, parseInt(root.querySelector("#pay-chests").value) || 0),
          bags: Math.max(0, parseInt(root.querySelector("#pay-bags").value) || 0),
          handfuls: Math.max(0, parseInt(root.querySelector("#pay-handfuls").value) || 0),
          coins: Math.max(0, parseInt(root.querySelector("#pay-coins").value) || 0)
        });
        root.querySelector("#pay-total-coins").value = payoutCoins;
        invalidateReportAndUpdate(root);
      });
    });

    // Total coins input -> update tier breakdown
    root.querySelector("#pay-total-coins")?.addEventListener("input", (e) => {
      payoutCoins = Math.max(0, parseInt(e.target.value) || 0);
      const breakdown = coinsToGold(payoutCoins);
      root.querySelector("#pay-chests").value = breakdown.chests;
      root.querySelector("#pay-bags").value = breakdown.bags;
      root.querySelector("#pay-handfuls").value = breakdown.handfuls;
      root.querySelector("#pay-coins").value = breakdown.coins;
      invalidateReportAndUpdate(root);
    });

    // Quick percentage buttons (read the live treasury)
    root.querySelectorAll(".dh-pct-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const pct = Number(btn.dataset.pct);
        const treasuryCoins = goldToCoins(party.system?.gold);
        setInputsFromCoins(root, Math.floor(treasuryCoins * pct));
        invalidateReportAndUpdate(root);
      });
    });

    // Delegated events on the crew table
    const tbody = root.querySelector("#dh-crew-tbody");

    const handleRosterChange = (e) => {
      const row = e.target.closest("tr");
      if (!row) return;
      const member = crew[Number(row.dataset.index)];
      if (!member) return;

      member.active = row.querySelector(".crew-active").checked;
      member.name = row.querySelector(".crew-name").value;
      const stationSelect = row.querySelector(".crew-station");
      member.shares = Number(stationSelect.value);
      member.station = stationSelect.options[stationSelect.selectedIndex].text;
      member.count = Math.max(0, parseInt(row.querySelector(".crew-count").value) || 0);

      invalidateReportAndUpdate(root);
    };

    tbody?.addEventListener("input", handleRosterChange);
    tbody?.addEventListener("change", handleRosterChange);

    tbody?.addEventListener("click", (e) => {
      const deleteBtn = e.target.closest(".crew-delete");
      if (!deleteBtn) return;
      crew.splice(Number(deleteBtn.dataset.index), 1);
      rebuildTable(root);
    });

    // --- Drag-and-Drop Row Reordering ---
    let dragSrcIndex = null;

    const clearDropIndicators = () => {
      tbody?.querySelectorAll("tr").forEach((r) => {
        r.style.borderTop = "";
        r.style.borderBottom = "1px solid rgba(122,121,113,0.3)";
      });
    };

    tbody?.addEventListener("pointerdown", (e) => {
      const handle = e.target.closest(".crew-drag-handle");
      const row = e.target.closest("tr");
      if (!row) return;
      row.draggable = !!handle;
    });

    tbody?.addEventListener("dragstart", (e) => {
      const row = e.target.closest("tr");
      if (!row || !row.draggable) {
        e.preventDefault();
        return;
      }
      dragSrcIndex = Number(row.dataset.index);
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", String(dragSrcIndex));
      requestAnimationFrame(() => {
        row.style.opacity = "0.4";
      });
    });

    tbody?.addEventListener("dragover", (e) => {
      if (dragSrcIndex === null) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";

      const targetRow = e.target.closest("tr");
      clearDropIndicators();
      if (!targetRow) return;

      const rect = targetRow.getBoundingClientRect();
      const insertAfter = e.clientY > rect.top + rect.height / 2;
      if (insertAfter) {
        targetRow.style.borderBottom = "2px solid #f0a500";
      } else {
        targetRow.style.borderTop = "2px solid #f0a500";
      }
    });

    tbody?.addEventListener("dragleave", (e) => {
      if (!tbody.contains(e.relatedTarget)) {
        clearDropIndicators();
      }
    });

    tbody?.addEventListener("drop", (e) => {
      if (dragSrcIndex === null) return;
      e.preventDefault();

      const targetRow = e.target.closest("tr");
      if (targetRow) {
        const targetIndex = Number(targetRow.dataset.index);
        const rect = targetRow.getBoundingClientRect();
        const insertAfter = e.clientY > rect.top + rect.height / 2;

        let destIndex = insertAfter ? targetIndex + 1 : targetIndex;
        if (dragSrcIndex < destIndex) destIndex -= 1;

        if (destIndex !== dragSrcIndex && destIndex >= 0 && destIndex < crew.length) {
          const [moved] = crew.splice(dragSrcIndex, 1);
          crew.splice(destIndex, 0, moved);
          rebuildTable(root);
        }
      }
      dragSrcIndex = null;
      clearDropIndicators();
    });

    tbody?.addEventListener("dragend", () => {
      dragSrcIndex = null;
      clearDropIndicators();
      tbody.querySelectorAll("tr").forEach((r) => {
        r.draggable = false;
        r.style.opacity = "1";
      });
    });

    // Add row
    root.querySelector("#dh-add-row")?.addEventListener("click", () => {
      crew.push({
        name: "New Crew",
        station: "Unranked Crew (1)",
        shares: 1,
        count: 1,
        active: true
      });
      rebuildTable(root);
    });

    // Save roster to Party Actor flags
    root.querySelector("#dh-save-flags")?.addEventListener("click", async () => {
      if (!canEdit) return;
      await party.setFlag(CONFIG.flagScope, CONFIG.flagKey, crew);
      ui.notifications.info(`Crew roster saved to ${party.name}'s flags.`);
    });

    // Send report to ChatMessage
    root.querySelector("#dh-btn-chat")?.addEventListener("click", async () => {
      const snap = snapshot();
      if (snap.paid <= 0) {
        ui.notifications.warn("Nothing to report — total distributed payout is 0.");
        return;
      }

      const activeLines = crew
        .filter((m) => snap.perHead.has(m))
        .map((m) => {
          const each = snap.perHead.get(m);
          const qtyLabel = m.count > 1 ? ` (×${m.count})` : "";
          return `<tr>
            <td><strong>${foundry.utils.escapeHTML(m.name)}</strong>${qtyLabel}<br><small>${m.shares} share${m.shares !== 1 ? "s" : ""} each</small></td>
            <td style="text-align:right; vertical-align:middle;">${formatCoins(each)}<br><small>(${each} Coins)</small></td>
          </tr>`;
        })
        .join("");

      const chatHtml = `
      <div class="daggerheart chat-card">
        <h3 style="border-bottom:1px solid #444; padding-bottom:4px;">🏴‍☠️ Pirate Prize Shares</h3>
        <p style="margin:4px 0;">
          <strong>Prize Pool:</strong> ${formatCoins(snap.payoutCoins)} (${snap.payoutCoins.toLocaleString()} Coins)<br>
          <strong>Total Shares:</strong> ${snap.totalShares} &nbsp;|&nbsp; <strong>1 Share ≈</strong> ${formatCoins(snap.oneShareCoins)} (${snap.oneShareCoins}c)
        </p>
        <table style="width:100%; border-collapse:collapse; font-size:12px;">
          <thead>
            <tr style="border-bottom:1px solid #666;">
              <th style="text-align:left;">Crew / Station</th>
              <th style="text-align:right;">Payout (Each)</th>
            </tr>
          </thead>
          <tbody>${activeLines}</tbody>
        </table>
        <hr>
        <p style="margin:4px 0; font-size:12px;">
          <strong>Total Paid Out:</strong> ${formatCoins(snap.paid)} (${snap.paid.toLocaleString()}c)<br>
          <strong>Left in Treasury:</strong> ${formatCoins(snap.remainingTreasuryCoins)} (${snap.remainingTreasuryCoins.toLocaleString()}c)
        </p>
      </div>`;

      await ChatMessage.create({
        author: game.user.id,
        speaker: ChatMessage.getSpeaker({ actor: party }),
        content: chatHtml
      });

      reportSentForCurrentState = true;
      updateCalculations(root);
      ui.notifications.info("Dividend report posted to chat. You may now deduct from the treasury.");
    });

    // Deduct from Party Actor treasury (always recalculated from the live treasury)
    root.querySelector("#dh-btn-deduct")?.addEventListener("click", async () => {
      if (!canEdit) {
        ui.notifications.warn("You need Owner permissions on the Party Actor.");
        return;
      }
      if (!reportSentForCurrentState) {
        ui.notifications.warn("Please send the report to chat first.");
        return;
      }

      const before = snapshot();
      if (before.paid <= 0 || before.remainingTreasuryCoins < 0) {
        updateCalculations(root);
        ui.notifications.warn("Payout is empty or exceeds the current treasury.");
        return;
      }

      const confirmed = await DialogV2.confirm({
        window: { title: "Confirm Treasury Deduction" },
        content: `<p>Deduct <strong>${formatCoins(before.paid)}</strong> (${before.paid.toLocaleString()} Coins) from <strong>${foundry.utils.escapeHTML(party.name)}</strong>?</p>
                  <p>New Treasury: <strong>${formatCoins(before.remainingTreasuryCoins)}</strong></p>`
      });
      if (!confirmed) return;

      // The treasury may have changed while the confirm dialog was open: re-read it.
      const live = snapshot();
      if (live.paid <= 0 || live.remainingTreasuryCoins < 0) {
        invalidateReportAndUpdate(root);
        ui.notifications.error("The treasury changed in the meantime; nothing was deducted. Please check the numbers and try again.");
        return;
      }

      const newGold = coinsToGold(live.remainingTreasuryCoins);
      await party.setFlag(CONFIG.flagScope, CONFIG.flagKey, crew);
      await party.update({
        "system.gold.chests": newGold.chests,
        "system.gold.bags": newGold.bags,
        "system.gold.handfuls": newGold.handfuls,
        "system.gold.coins": newGold.coins
      });

      // Post short vamp-style deduction confirmation to chat
      const vampHtml = `
      <div class="daggerheart chat-card">
        <h3 style="border-bottom:1px solid #444; padding-bottom:4px;">🩸 The Ledger Is Settled</h3>
        <p style="margin:4px 0; font-style:italic; opacity:0.9;">
          The coffers of <strong>${foundry.utils.escapeHTML(party.name)}</strong> have been bled dry of the crew's due. Every coin accounted for—not a drop spilled.
        </p>
        <p style="margin:6px 0 2px; font-size:12px;">
          <strong>Total Paid Out:</strong> ${formatCoins(live.paid)} (${live.paid.toLocaleString()}c)<br>
          <strong>Remaining Treasury:</strong> ${formatCoins(live.remainingTreasuryCoins)} (${live.remainingTreasuryCoins.toLocaleString()}c)
        </p>
      </div>`;

      await ChatMessage.create({
        author: game.user.id,
        speaker: ChatMessage.getSpeaker({ actor: party }),
        content: vampHtml
      });

      setInputsFromCoins(root, 0);
      invalidateReportAndUpdate(root);

      ui.notifications.info(`Deducted ${formatCoins(live.paid)} from ${party.name}.`);
    });
  });

  await dialog.render({ force: true });
})();