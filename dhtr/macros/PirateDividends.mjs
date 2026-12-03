/**
 * Daggerheart Pirate Prize Shares Macro (FoundryVTT v12+ / v13+ DialogV2)
 * - Compact single-row payout header + percentage strip
 * - Flex-expanding Crew Roster for maximum editing space
 * - 1:10 conversion per step (1 Chest = 10 Bags = 100 Handfuls = 1,000 Coins)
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

function formatCoins(totalCoins) {
    return formatGold(coinsToGold(totalCoins));
}

// --- Main Execution ---

(async () => {
    const { DialogV2 } = foundry.applications.api;

    const party = game.actors.get(CONFIG.partyActorId);
    if (!party) {
        ui.notifications.error(`Party Actor (${CONFIG.partyActorId}) not found.`);
        return;
    }

    if (!party.isOwner && !game.user.isGM) {
        ui.notifications.warn("You need Owner permissions on the Party Actor to manage dividends and flags.");
    }

    let crew = foundry.utils.deepClone(party.getFlag(CONFIG.flagScope, CONFIG.flagKey));
    if (!Array.isArray(crew) || crew.length === 0) {
        crew = foundry.utils.deepClone(CONFIG.defaultCrew);
        if (party.isOwner || game.user.isGM) {
            await party.setFlag(CONFIG.flagScope, CONFIG.flagKey, crew);
        }
    }

    let payoutCoins = 0;
    let lastCalc = {};

    const renderRosterRows = () => {
        return crew
            .map((member, idx) => {
                const optionsHtml = STATION_OPTIONS.map(
                    (opt) =>
                        `<option value="${opt.shares}" ${Number(member.shares) === opt.shares ? "selected" : ""}>${opt.label}</option>`
                ).join("");

                return `
        <tr data-index="${idx}">
          <td style="text-align:center;">
            <input type="checkbox" class="crew-active" ${member.active ? "checked" : ""} title="Include in payout"/>
          </td>
          <td>
            <input type="text" class="crew-name" value="${foundry.utils.escapeHTML(member.name)}"/>
          </td>
          <td>
            <select class="crew-station">
              ${optionsHtml}
            </select>
          </td>
          <td style="text-align:center;">
            <input type="number" class="crew-count" value="${member.count}" min="0" step="1"/>
          </td>
          <td class="crew-row-shares" style="text-align:right; font-weight:bold; padding-right:6px;">
            ${member.active ? member.shares * member.count : 0}
          </td>
          <td class="crew-row-payout" style="text-align:right; padding-right:4px; font-size:0.9em;">
            -
          </td>
          <td style="text-align:center;">
            <button type="button" class="crew-delete" data-index="${idx}" title="Remove">
              <i class="fas fa-trash"></i>
            </button>
          </td>
        </tr>`;
            })
            .join("");
    };

    const content = `
  <style>
    .dh-prize-wrap {
      font-size: 12.5px;
      display: flex;
      flex-direction: column;
      gap: 6px;
      height: 100%;
      min-height: 520px;
    }
    .dh-prize-box {
      background: rgba(0, 0, 0, 0.08);
      border: 1px solid var(--color-border-light-primary, #7a7971);
      border-radius: 4px;
      padding: 6px 8px;
      flex-shrink: 0;
    }
    /* Compact Top Bar */
    .dh-top-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: nowrap;
    }
    .dh-treasury-pill {
      display: flex;
      flex-direction: column;
      line-height: 1.2;
      min-width: 150px;
    }
    .dh-treasury-pill .dh-lbl {
      font-size: 10px;
      text-transform: uppercase;
      opacity: 0.75;
      font-weight: bold;
    }
    .dh-treasury-pill .dh-val {
      font-weight: bold;
      font-size: 12px;
      white-space: nowrap;
    }
    .dh-tier-strip {
      display: flex;
      align-items: center;
      gap: 5px;
    }
    .dh-tier-field {
      display: flex;
      flex-direction: column;
      align-items: center;
      font-size: 10px;
      font-weight: bold;
      line-height: 1.1;
    }
    .dh-tier-field span {
      margin-bottom: 2px;
      opacity: 0.85;
    }
    .dh-tier-field input {
      width: 52px;
      height: 24px;
      padding: 0 3px;
      text-align: center;
      font-weight: bold;
      font-size: 12px;
    }
    .dh-tier-field.dh-total-field {
      border-left: 1px solid var(--color-border-light-primary, #7a7971);
      padding-left: 6px;
      margin-left: 2px;
    }
    .dh-tier-field.dh-total-field input {
      width: 74px;
    }
    /* Row 2: Quick Percentage Strip */
    .dh-pct-row {
      display: flex;
      align-items: center;
      gap: 4px;
      margin-top: 5px;
      padding-top: 5px;
      border-top: 1px solid rgba(122, 121, 113, 0.35);
    }
    .dh-pct-row .dh-pct-label {
      font-size: 11px;
      font-weight: bold;
      opacity: 0.8;
      margin-right: 4px;
      white-space: nowrap;
    }
    .dh-pct-row button {
      flex: 1;
      height: 22px;
      min-height: 22px;
      line-height: 1;
      font-size: 11px;
      padding: 0 4px;
    }
    /* Expanding Crew Roster Box */
    .dh-roster-box {
      flex: 1 1 auto;
      display: flex;
      flex-direction: column;
      min-height: 240px;
      overflow: hidden;
    }
    .dh-roster-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 4px;
      flex-shrink: 0;
    }
    .dh-roster-header button {
      height: 22px;
      min-height: 22px;
      line-height: 1;
      font-size: 11px;
      padding: 0 8px;
    }
    .dh-roster-scroll {
      flex: 1 1 auto;
      overflow-y: auto;
      border-top: 1px solid var(--color-border-light-primary, #7a7971);
    }
    .dh-prize-table {
      width: 100%;
      border-collapse: collapse;
    }
    .dh-prize-table thead th {
      position: sticky;
      top: 0;
      background: var(--color-bg-option, #222);
      z-index: 1;
      text-align: left;
      border-bottom: 1px solid var(--color-border-light-primary, #7a7971);
      padding: 4px 3px;
      font-size: 11px;
    }
    .dh-prize-table tbody tr {
      border-bottom: 1px solid rgba(122, 121, 113, 0.3);
    }
    .dh-prize-table td {
      padding: 2px 3px;
      vertical-align: middle;
    }
    .dh-prize-table input[type="text"],
    .dh-prize-table select {
      width: 100%;
      height: 24px;
      font-size: 12px;
      padding: 0 4px;
    }
    .dh-prize-table input[type="number"] {
      width: 48px;
      height: 24px;
      text-align: center;
      font-size: 12px;
      padding: 0 2px;
    }
    .dh-prize-table .crew-delete {
      width: 24px;
      height: 24px;
      min-height: 24px;
      line-height: 1;
      padding: 0;
    }
    /* Compact Summary Grid */
    .dh-summary-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 2px 12px;
      font-size: 12px;
    }
    .dh-actions {
      display: flex;
      gap: 8px;
      flex-shrink: 0;
    }
    .dh-actions button {
      flex: 1;
      height: 30px;
      font-weight: bold;
    }
    .dh-warn { color: #d32f2f; font-weight: bold; }
    .dh-ok { color: #388e3c; font-weight: bold; }
  </style>

  <div class="dh-prize-wrap">
    <!-- Compact Top Bar: Treasury + Single-Row Payout Inputs + Percentage Row -->
    <div class="dh-prize-box">
      <div class="dh-top-row">
        <div class="dh-treasury-pill">
          <span class="dh-lbl">Party Treasury</span>
          <span class="dh-val" id="dh-treasury-display" title="Current Party Gold"></span>
        </div>

        <div class="dh-tier-strip">
          <label class="dh-tier-field" title="1 Chest = 1,000 Coins">
            <span>Chests</span>
            <input type="number" id="pay-chests" min="0" value="0"/>
          </label>
          <label class="dh-tier-field" title="1 Bag = 100 Coins">
            <span>Bags</span>
            <input type="number" id="pay-bags" min="0" value="0"/>
          </label>
          <label class="dh-tier-field" title="1 Handful = 10 Coins">
            <span>Handfuls</span>
            <input type="number" id="pay-handfuls" min="0" value="0"/>
          </label>
          <label class="dh-tier-field" title="1 Coin">
            <span>Coins</span>
            <input type="number" id="pay-coins" min="0" value="0"/>
          </label>
          <label class="dh-tier-field dh-total-field" title="Total payout converted to base Coins">
            <span>Total Coins</span>
            <input type="number" id="pay-total-coins" min="0" value="0"/>
          </label>
        </div>
      </div>

      <div class="dh-pct-row">
        <span class="dh-pct-label">Quick Payout:</span>
        <button type="button" class="dh-pct-btn" data-pct="0.25">25%</button>
        <button type="button" class="dh-pct-btn" data-pct="0.50">50%</button>
        <button type="button" class="dh-pct-btn" data-pct="0.75">75%</button>
        <button type="button" class="dh-pct-btn" data-pct="1.00">100%</button>
        <button type="button" class="dh-pct-btn" data-pct="0" style="flex: 0.7;">Clear</button>
      </div>
    </div>

    <!-- Main Space: Crew Roster -->
    <div class="dh-prize-box dh-roster-box">
      <div class="dh-roster-header">
        <strong>Crew & Prize Shares</strong>
        <div style="display:flex; gap:4px;">
          <button type="button" id="dh-add-row">
            <i class="fas fa-plus"></i> Add Entry
          </button>
          <button type="button" id="dh-save-flags">
            <i class="fas fa-save"></i> Save Roster
          </button>
        </div>
      </div>
      <div class="dh-roster-scroll">
        <table class="dh-prize-table">
          <thead>
            <tr>
              <th style="width:28px; text-align:center;" title="Present / Paid">Pay</th>
              <th>Name / Group</th>
              <th style="width:145px;">Station</th>
              <th style="width:52px; text-align:center;">Qty</th>
              <th style="width:48px; text-align:right;">Shares</th>
              <th style="width:155px; text-align:right;">Each Gets</th>
              <th style="width:28px;"></th>
            </tr>
          </thead>
          <tbody id="dh-crew-tbody">
            ${renderRosterRows()}
          </tbody>
        </table>
      </div>
    </div>

    <!-- Compact Live Preview -->
    <div class="dh-prize-box" id="dh-preview-box">
      <div class="dh-summary-grid">
        <div><strong>Active Shares:</strong> <span id="prev-total-shares">0</span></div>
        <div><strong>1 Share:</strong> <span id="prev-one-share">0 Coins</span></div>
        <div><strong>Total Paid:</strong> <span id="prev-total-paid">0 Coins</span></div>
        <div><strong>Remaining:</strong> <span id="prev-remaining-treasury"></span></div>
      </div>
      <div id="prev-remainder" style="font-size:11px; opacity:0.8; margin-top:2px;"></div>
      <div id="prev-status-msg" style="font-size:11.5px; margin-top:2px;"></div>
    </div>

    <!-- Action Buttons -->
    <div class="dh-actions">
      <button type="button" id="dh-btn-chat">
        <i class="fas fa-comment-alt"></i> Send Report to Chat
      </button>
      <button type="button" id="dh-btn-deduct">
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
        const currentGold = party.system.gold;
        const treasuryCoins = goldToCoins(currentGold);
        const treasuryEl = root.querySelector("#dh-treasury-display");
        treasuryEl.textContent = `${treasuryCoins.toLocaleString()} Coins`;
        treasuryEl.title = formatGold(currentGold);

        let totalShares = 0;
        crew.forEach((m) => {
            if (m.active && m.count > 0) {
                totalShares += Number(m.shares) * Number(m.count);
            }
        });

        const oneShareCoins = totalShares > 0 ? Math.floor(payoutCoins / totalShares) : 0;
        const totalDistributedCoins = Math.round(oneShareCoins * totalShares);
        const undistributedRemainder = payoutCoins - totalDistributedCoins;
        const remainingTreasuryCoins = treasuryCoins - totalDistributedCoins;

        root.querySelectorAll("#dh-crew-tbody tr").forEach((row) => {
            const idx = Number(row.dataset.index);
            const m = crew[idx];
            const rowShares = m.active ? Number(m.shares) * Number(m.count) : 0;
            const individualCoins = m.active && m.count > 0 ? Math.floor(oneShareCoins * Number(m.shares)) : 0;

            row.querySelector(".crew-row-shares").textContent = rowShares;
            row.querySelector(".crew-row-payout").textContent =
                m.active && m.count > 0 ? `${formatCoins(individualCoins)} (${individualCoins}c)` : "—";
        });

        root.querySelector("#prev-total-shares").textContent = totalShares;
        root.querySelector("#prev-one-share").textContent = `${formatCoins(oneShareCoins)} (${oneShareCoins}c)`;
        root.querySelector("#prev-total-paid").textContent = `${formatCoins(totalDistributedCoins)} (${totalDistributedCoins.toLocaleString()}c)`;
        root.querySelector("#prev-remainder").textContent =
            undistributedRemainder > 0 ? `Note: ${undistributedRemainder}c indivisible remainder stays in treasury.` : "";

        const remainingEl = root.querySelector("#prev-remaining-treasury");
        const statusEl = root.querySelector("#prev-status-msg");
        const deductBtn = root.querySelector("#dh-btn-deduct");

        if (remainingTreasuryCoins < 0) {
            remainingEl.innerHTML = `<span class="dh-warn">Insufficient Funds!</span>`;
            statusEl.innerHTML = `<span class="dh-warn">Payout exceeds treasury by ${formatCoins(Math.abs(remainingTreasuryCoins))}.</span>`;
            deductBtn.disabled = true;
        } else if (totalDistributedCoins <= 0) {
            remainingEl.textContent = `${treasuryCoins.toLocaleString()}c`;
            statusEl.innerHTML = `<span style="opacity:0.8;">Select a payout amount large enough to award at least 1 coin per share.</span>`;
            deductBtn.disabled = true;
        } else {
            remainingEl.innerHTML = `<span class="dh-ok">${formatCoins(remainingTreasuryCoins)} (${remainingTreasuryCoins.toLocaleString()}c)</span>`;
            statusEl.innerHTML = "";
            deductBtn.disabled = false;
        }

        lastCalc = {
            treasuryCoins,
            payoutCoins,
            totalShares,
            oneShareCoins,
            totalDistributedCoins,
            undistributedRemainder,
            remainingTreasuryCoins,
            newGoldState: coinsToGold(remainingTreasuryCoins)
        };
    }

    function rebuildTable(root) {
        root.querySelector("#dh-crew-tbody").innerHTML = renderRosterRows();
        updateCalculations(root);
    }

    const dialog = new DialogV2({
        window: {
            title: `Pirate Prize Shares — ${party.name}`,
            icon: "fas fa-skull-crossbones",
            resizable: true
        },
        position: {
            width: 680,
            height: 680
        },
        content,
        buttons: [
            {
                action: "close",
                label: "Close",
                icon: "fas fa-times"
            }
        ],
        render: (event, app) => {
            const root = app?.element ?? event.target.element;
            updateCalculations(root);

            // Tier inputs -> update total coins
            ["#pay-chests", "#pay-bags", "#pay-handfuls", "#pay-coins"].forEach((selector) => {
                root.querySelector(selector).addEventListener("input", () => {
                    payoutCoins = goldToCoins({
                        chests: Math.max(0, parseInt(root.querySelector("#pay-chests").value) || 0),
                        bags: Math.max(0, parseInt(root.querySelector("#pay-bags").value) || 0),
                        handfuls: Math.max(0, parseInt(root.querySelector("#pay-handfuls").value) || 0),
                        coins: Math.max(0, parseInt(root.querySelector("#pay-coins").value) || 0)
                    });
                    root.querySelector("#pay-total-coins").value = payoutCoins;
                    updateCalculations(root);
                });
            });

            // Total coins input -> update tier breakdown
            root.querySelector("#pay-total-coins").addEventListener("input", (e) => {
                payoutCoins = Math.max(0, parseInt(e.target.value) || 0);
                const breakdown = coinsToGold(payoutCoins);
                root.querySelector("#pay-chests").value = breakdown.chests;
                root.querySelector("#pay-bags").value = breakdown.bags;
                root.querySelector("#pay-handfuls").value = breakdown.handfuls;
                root.querySelector("#pay-coins").value = breakdown.coins;
                updateCalculations(root);
            });

            // Quick percentage buttons
            root.querySelectorAll(".dh-pct-btn").forEach((btn) => {
                btn.addEventListener("click", () => {
                    const pct = Number(btn.dataset.pct);
                    const treasuryCoins = goldToCoins(party.system.gold);
                    setInputsFromCoins(root, Math.floor(treasuryCoins * pct));
                    updateCalculations(root);
                });
            });

            // Delegated events on the crew table
            const tbody = root.querySelector("#dh-crew-tbody");

            const handleRosterChange = (e) => {
                const row = e.target.closest("tr");
                if (!row) return;
                const idx = Number(row.dataset.index);
                const member = crew[idx];
                if (!member) return;

                member.active = row.querySelector(".crew-active").checked;
                member.name = row.querySelector(".crew-name").value;
                const stationSelect = row.querySelector(".crew-station");
                member.shares = Number(stationSelect.value);
                member.station = stationSelect.options[stationSelect.selectedIndex].text;
                member.count = Math.max(0, parseInt(row.querySelector(".crew-count").value) || 0);

                updateCalculations(root);
            };

            tbody.addEventListener("input", handleRosterChange);
            tbody.addEventListener("change", handleRosterChange);

            tbody.addEventListener("click", (e) => {
                const deleteBtn = e.target.closest(".crew-delete");
                if (!deleteBtn) return;
                const idx = Number(deleteBtn.dataset.index);
                crew.splice(idx, 1);
                rebuildTable(root);
            });

            // Add row
            root.querySelector("#dh-add-row").addEventListener("click", () => {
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
            root.querySelector("#dh-save-flags").addEventListener("click", async () => {
                await party.setFlag(CONFIG.flagScope, CONFIG.flagKey, crew);
                ui.notifications.info(`Crew roster saved to ${party.name}'s flags.`);
            });

            // Send report to ChatMessage
            root.querySelector("#dh-btn-chat").addEventListener("click", async () => {
                if (lastCalc.totalDistributedCoins <= 0) {
                    ui.notifications.warn("Nothing to report — total distributed payout is 0.");
                    return;
                }

                const activeLines = crew
                    .filter((m) => m.active && m.count > 0)
                    .map((m) => {
                        const eachCoins = Math.floor(lastCalc.oneShareCoins * Number(m.shares));
                        const qtyLabel = m.count > 1 ? ` (×${m.count})` : "";
                        return `<tr>
              <td><strong>${foundry.utils.escapeHTML(m.name)}</strong>${qtyLabel}<br><small>${m.shares} share${m.shares !== 1 ? "s" : ""} each</small></td>
              <td style="text-align:right; vertical-align:middle;">${formatCoins(eachCoins)}<br><small>(${eachCoins} Coins)</small></td>
            </tr>`;
                    })
                    .join("");

                const chatHtml = `
        <div class="daggerheart chat-card">
          <h3 style="border-bottom:1px solid #444; padding-bottom:4px;">🏴‍☠️ Pirate Prize Shares</h3>
          <p style="margin:4px 0;">
            <strong>Prize Pool:</strong> ${formatCoins(lastCalc.payoutCoins)} (${lastCalc.payoutCoins.toLocaleString()} Coins)<br>
            <strong>Total Shares:</strong> ${lastCalc.totalShares} &nbsp;|&nbsp; <strong>1 Share:</strong> ${formatCoins(lastCalc.oneShareCoins)} (${lastCalc.oneShareCoins}c)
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
            <strong>Total Paid Out:</strong> ${formatCoins(lastCalc.totalDistributedCoins)} (${lastCalc.totalDistributedCoins.toLocaleString()}c)<br>
            <strong>Remaining Treasury:</strong> ${formatCoins(lastCalc.remainingTreasuryCoins)} (${lastCalc.remainingTreasuryCoins.toLocaleString()}c)
          </p>
        </div>`;

                await ChatMessage.create({
                    user: game.user.id,
                    speaker: ChatMessage.getSpeaker({ actor: party }),
                    content: chatHtml
                });
                ui.notifications.info("Dividend report posted to chat.");
            });

            // Deduct from Party Actor treasury using DialogV2.confirm
            root.querySelector("#dh-btn-deduct").addEventListener("click", async () => {
                if (lastCalc.totalDistributedCoins <= 0 || lastCalc.remainingTreasuryCoins < 0) return;

                const confirmed = await DialogV2.confirm({
                    window: { title: "Confirm Treasury Deduction" },
                    content: `<p>Deduct <strong>${formatCoins(lastCalc.totalDistributedCoins)}</strong> (${lastCalc.totalDistributedCoins.toLocaleString()} Coins) from <strong>${foundry.utils.escapeHTML(party.name)}</strong>?</p>
                    <p>New Treasury: <strong>${formatCoins(lastCalc.remainingTreasuryCoins)}</strong></p>`
                });

                if (!confirmed) return;

                await party.setFlag(CONFIG.flagScope, CONFIG.flagKey, crew);
                await party.update({
                    "system.gold.chests": lastCalc.newGoldState.chests,
                    "system.gold.bags": lastCalc.newGoldState.bags,
                    "system.gold.handfuls": lastCalc.newGoldState.handfuls,
                    "system.gold.coins": lastCalc.newGoldState.coins
                });

                setInputsFromCoins(root, 0);
                updateCalculations(root);

                ui.notifications.info(`Deducted ${formatCoins(lastCalc.totalDistributedCoins)} from ${party.name}.`);
            });
        }
    });

    dialog.render({ force: true });
})();