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

    const renderRosterRows = () => {
        return crew
            .map((member, idx) => {
                const optionsHtml = STATION_OPTIONS.map(
                    (opt) =>
                        `<option value="${opt.shares}" ${Number(member.shares) === opt.shares ? "selected" : ""}>${opt.label}</option>`
                ).join("");

                return `
        <tr data-index="${idx}" style="border-bottom: 1px solid #444;">
          <td style="text-align:center;">
            <input type="checkbox" class="crew-active" ${member.active ? "checked" : ""} title="Include in payout"/>
          </td>
          <td>
            <input type="text" class="crew-name" value="${foundry.utils.escapeHTML(member.name)}" style="width: 100%;"/>
          </td>
          <td>
            <select class="crew-station" style="width: 100%;">
              ${optionsHtml}
            </select>
          </td>
          <td style="text-align:center;">
            <input type="number" class="crew-count" value="${member.count}" min="0" step="1" style="width: 50px; text-align:center;"/>
          </td>
          <td class="crew-row-shares" style="text-align:right; font-weight:bold; padding-right:6px;">
            ${member.active ? member.shares * member.count : 0}
          </td>
          <td class="crew-row-payout" style="text-align:right; padding-right:4px; font-size:0.9em;">
            -
          </td>
          <td style="text-align:center;">
            <button type="button" class="crew-delete" data-index="${idx}" style="width:24px; height:24px; line-height:1; padding:0;" title="Remove">
              <i class="fas fa-trash"></i>
            </button>
          </td>
        </tr>`;
            })
            .join("");
    };

    const content = `
  <style>
    .dh-prize-wrap { font-size: 13px; }
    .dh-prize-box { background: rgba(0,0,0,0.06); border: 1px solid #7a7971; border-radius: 4px; padding: 8px; margin-bottom: 8px; }
    .dh-prize-table { width: 100%; border-collapse: collapse; margin-top: 4px; }
    .dh-prize-table th { text-align: left; border-bottom: 2px solid #7a7971; padding: 4px 2px; font-size: 12px; }
    .dh-prize-table td { padding: 3px 2px; }
    .dh-tier-inputs { display: flex; gap: 6px; align-items: flex-end; margin-top: 4px; }
    .dh-tier-inputs label { display: flex; flex-direction: column; flex: 1; font-weight: bold; font-size: 11px; }
    .dh-tier-inputs input { text-align: center; font-weight: bold; }
    .dh-quick-btns { display: flex; gap: 4px; margin-top: 6px; }
    .dh-quick-btns button { flex: 1; line-height: 20px; font-size: 11px; padding: 0 4px; }
    .dh-warn { color: #a80000; font-weight: bold; }
    .dh-ok { color: #1b5e20; font-weight: bold; }
  </style>

  <div class="dh-prize-wrap">
    <!-- Treasury Overview -->
    <div class="dh-prize-box">
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <strong>Party Treasury (${foundry.utils.escapeHTML(party.name)}):</strong>
        <span id="dh-treasury-display"></span>
      </div>

      <div style="margin-top:6px;">
        <strong>Select Payout (by Tier or Total Coins):</strong>
        <div class="dh-tier-inputs">
          <label>Chests (1000) <input type="number" id="pay-chests" min="0" value="0"/></label>
          <label>Bags (100) <input type="number" id="pay-bags" min="0" value="0"/></label>
          <label>Handfuls (10) <input type="number" id="pay-handfuls" min="0" value="0"/></label>
          <label>Coins (1) <input type="number" id="pay-coins" min="0" value="0"/></label>
          <label style="flex: 1.3; border-left: 1px solid #7a7971; padding-left: 6px;">Total in Coins
            <input type="number" id="pay-total-coins" min="0" value="0"/>
          </label>
        </div>
        <div class="dh-quick-btns">
          <button type="button" class="dh-pct-btn" data-pct="0.25">25% Treasury</button>
          <button type="button" class="dh-pct-btn" data-pct="0.50">50% Treasury</button>
          <button type="button" class="dh-pct-btn" data-pct="0.75">75% Treasury</button>
          <button type="button" class="dh-pct-btn" data-pct="1.00">100% Treasury</button>
        </div>
      </div>
    </div>

    <!-- Crew Roster -->
    <div class="dh-prize-box" style="max-height: 260px; overflow-y: auto;">
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <strong>Crew & Prize Shares</strong>
        <div>
          <button type="button" id="dh-add-row" style="width:auto; padding:0 8px; line-height:22px;">
            <i class="fas fa-plus"></i> Add Entry
          </button>
          <button type="button" id="dh-save-flags" style="width:auto; padding:0 8px; line-height:22px;">
            <i class="fas fa-save"></i> Save Roster
          </button>
        </div>
      </div>
      <table class="dh-prize-table">
        <thead>
          <tr>
            <th style="width:26px; text-align:center;" title="Present / Paid">Pay</th>
            <th>Name / Group</th>
            <th style="width:145px;">Station</th>
            <th style="width:52px; text-align:center;">Qty</th>
            <th style="width:52px; text-align:right;">Shares</th>
            <th style="width:145px; text-align:right;">Each Gets</th>
            <th style="width:28px;"></th>
          </tr>
        </thead>
        <tbody id="dh-crew-tbody">
          ${renderRosterRows()}
        </tbody>
      </table>
    </div>

    <!-- Live Calculation Preview -->
    <div class="dh-prize-box" id="dh-preview-box">
      <div><strong>Total Active Shares:</strong> <span id="prev-total-shares">0</span></div>
      <div><strong>Value of 1 Share:</strong> <span id="prev-one-share">0 Coins</span></div>
      <div><strong>Total Paid Out:</strong> <span id="prev-total-paid">0 Coins</span> <span id="prev-remainder" style="font-size:0.9em; color:#555;"></span></div>
      <div><strong>Treasury After Deduction:</strong> <span id="prev-remaining-treasury"></span></div>
      <div id="prev-status-msg" style="margin-top:4px;"></div>
    </div>

    <!-- Action Buttons -->
    <div style="display:flex; gap:8px; margin-top:8px;">
      <button type="button" id="dh-btn-chat" style="flex:1; font-weight:bold;">
        <i class="fas fa-comment-alt"></i> Send Report to Chat
      </button>
      <button type="button" id="dh-btn-deduct" style="flex:1; font-weight:bold;">
        <i class="fas fa-coins"></i> Deduct from Treasury
      </button>
    </div>
  </div>
  `;

    let lastCalc = {};

    function setInputsFromCoins(html, coins) {
        payoutCoins = Math.max(0, Math.floor(coins));
        const breakdown = coinsToGold(payoutCoins);
        html.find("#pay-chests").val(breakdown.chests);
        html.find("#pay-bags").val(breakdown.bags);
        html.find("#pay-handfuls").val(breakdown.handfuls);
        html.find("#pay-coins").val(breakdown.coins);
        html.find("#pay-total-coins").val(payoutCoins);
    }

    function updateCalculations(html) {
        const currentGold = party.system.gold;
        const treasuryCoins = goldToCoins(currentGold);
        html.find("#dh-treasury-display").text(`${formatGold(currentGold)} (${treasuryCoins.toLocaleString()} Coins)`);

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

        html.find("#dh-crew-tbody tr").each(function () {
            const idx = Number($(this).data("index"));
            const m = crew[idx];
            const rowShares = m.active ? Number(m.shares) * Number(m.count) : 0;
            const individualCoins = m.active && m.count > 0 ? Math.floor(oneShareCoins * Number(m.shares)) : 0;

            $(this).find(".crew-row-shares").text(rowShares);
            $(this)
                .find(".crew-row-payout")
                .text(m.active && m.count > 0 ? `${formatCoins(individualCoins)} (${individualCoins}c)` : "—");
        });

        html.find("#prev-total-shares").text(totalShares);
        html.find("#prev-one-share").text(`${formatCoins(oneShareCoins)} (${oneShareCoins} Coins)`);
        html.find("#prev-total-paid").text(`${formatCoins(totalDistributedCoins)} (${totalDistributedCoins.toLocaleString()} Coins)`);
        html
            .find("#prev-remainder")
            .text(undistributedRemainder > 0 ? `(${undistributedRemainder}c indivisible remainder stays in treasury)` : "");

        const statusEl = html.find("#prev-status-msg");
        const deductBtn = html.find("#dh-btn-deduct");

        if (remainingTreasuryCoins < 0) {
            html.find("#prev-remaining-treasury").html(`<span class="dh-warn">Insufficient Funds!</span>`);
            statusEl.html(`<span class="dh-warn">Payout exceeds current Party Treasury by ${formatCoins(Math.abs(remainingTreasuryCoins))}.</span>`);
            deductBtn.prop("disabled", true);
        } else if (totalDistributedCoins <= 0) {
            html.find("#prev-remaining-treasury").text(formatCoins(treasuryCoins));
            statusEl.html(`<span style="color:#555;">Enter a payout amount large enough to award at least 1 coin per share.</span>`);
            deductBtn.prop("disabled", true);
        } else {
            html
                .find("#prev-remaining-treasury")
                .html(`<span class="dh-ok">${formatCoins(remainingTreasuryCoins)} (${remainingTreasuryCoins.toLocaleString()} Coins)</span>`);
            statusEl.empty();
            deductBtn.prop("disabled", false);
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

    function rebuildTable(html) {
        html.find("#dh-crew-tbody").html(renderRosterRows());
        updateCalculations(html);
    }

    new Dialog(
        {
            title: `Pirate Prize Shares — ${party.name}`,
            content,
            buttons: {},
            render: (html) => {
                updateCalculations(html);

                // Tier inputs -> update total coins
                html.on("input", "#pay-chests, #pay-bags, #pay-handfuls, #pay-coins", () => {
                    const sum = goldToCoins({
                        chests: Math.max(0, parseInt(html.find("#pay-chests").val()) || 0),
                        bags: Math.max(0, parseInt(html.find("#pay-bags").val()) || 0),
                        handfuls: Math.max(0, parseInt(html.find("#pay-handfuls").val()) || 0),
                        coins: Math.max(0, parseInt(html.find("#pay-coins").val()) || 0)
                    });
                    payoutCoins = sum;
                    html.find("#pay-total-coins").val(payoutCoins);
                    updateCalculations(html);
                });

                // Total coins input -> update tier breakdown
                html.on("input", "#pay-total-coins", () => {
                    const val = Math.max(0, parseInt(html.find("#pay-total-coins").val()) || 0);
                    payoutCoins = val;
                    const breakdown = coinsToGold(payoutCoins);
                    html.find("#pay-chests").val(breakdown.chests);
                    html.find("#pay-bags").val(breakdown.bags);
                    html.find("#pay-handfuls").val(breakdown.handfuls);
                    html.find("#pay-coins").val(breakdown.coins);
                    updateCalculations(html);
                });

                // Quick percentage buttons
                html.on("click", ".dh-pct-btn", function () {
                    const pct = Number($(this).data("pct"));
                    const treasuryCoins = goldToCoins(party.system.gold);
                    setInputsFromCoins(html, Math.floor(treasuryCoins * pct));
                    updateCalculations(html);
                });

                // Crew edits
                html.on("change input", ".crew-active, .crew-name, .crew-station, .crew-count", function () {
                    const row = $(this).closest("tr");
                    const idx = Number(row.data("index"));
                    const member = crew[idx];

                    member.active = row.find(".crew-active").is(":checked");
                    member.name = row.find(".crew-name").val();
                    member.shares = Number(row.find(".crew-station").val());
                    member.station = row.find(".crew-station option:selected").text();
                    member.count = Math.max(0, parseInt(row.find(".crew-count").val()) || 0);

                    updateCalculations(html);
                });

                // Add row
                html.on("click", "#dh-add-row", () => {
                    crew.push({
                        name: "New Crew",
                        station: "Unranked Crew (1)",
                        shares: 1,
                        count: 1,
                        active: true
                    });
                    rebuildTable(html);
                });

                // Remove row
                html.on("click", ".crew-delete", function () {
                    const idx = Number($(this).data("index"));
                    crew.splice(idx, 1);
                    rebuildTable(html);
                });

                // Save roster to Party Actor flags
                html.on("click", "#dh-save-flags", async () => {
                    await party.setFlag(CONFIG.flagScope, CONFIG.flagKey, crew);
                    ui.notifications.info(`Crew roster saved to ${party.name}'s flags.`);
                });

                // Send report to ChatMessage
                html.on("click", "#dh-btn-chat", async () => {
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

                // Deduct from Party Actor treasury
                html.on("click", "#dh-btn-deduct", async () => {
                    if (lastCalc.totalDistributedCoins <= 0 || lastCalc.remainingTreasuryCoins < 0) return;

                    const confirmed = await Dialog.confirm({
                        title: "Confirm Treasury Deduction",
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

                    setInputsFromCoins(html, 0);
                    updateCalculations(html);

                    ui.notifications.info(`Deducted ${formatCoins(lastCalc.totalDistributedCoins)} from ${party.name}.`);
                });
            }
        },
        { width: 640 }
    ).render(true);
})();