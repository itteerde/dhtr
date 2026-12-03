/**
 * Party Status – Foundry VTT v14 macro (Daggerheart)
 *
 *  - Updates live: hooks are registered when the dialog opens and removed when it closes.
 *  - "Online players only" checkbox switches between online-only and all players.
 *  - Running the macro again while the dialog is open just brings it to the front.
 * 
 * img: 'icons/sundries/documents/document-sealed-signatures-red.webp'
 * 
 */

const ONLINE_ONLY_DEFAULT = false; // initial state of the checkbox (true = only players who are online)

(async () => {
    const { DialogV2 } = foundry.applications.api;
    const DIALOG_ID = "dh-party-status";

    const existing = foundry.applications.instances.get(DIALOG_ID);
    if (existing) {
        existing.bringToFront();
        return;
    }

    let onlineOnly = ONLINE_ONLY_DEFAULT;
    let trackedActorIds = new Set();
    let lastHtml = "";

    const esc = (s) => foundry.utils.escapeHTML(String(s ?? ""));

    const getStat = (objs, keys, defaultMax = 0) => {
        for (const obj of objs) {
            if (!obj) continue;
            for (const k of keys) {
                const valObj = foundry.utils.getProperty(obj, k);
                if (valObj && typeof valObj === "object" && "value" in valObj) {
                    const val = Number(valObj.value) || 0;
                    const max = Number(valObj.max) || defaultMax;
                    const pct = max > 0 ? Math.min(100, Math.max(0, Math.round((val / max) * 100))) : 0;
                    return { text: max > 0 ? `${val}/${max}` : `${val}`, pct };
                }
                if (typeof valObj === "number") {
                    const pct = defaultMax > 0 ? Math.min(100, Math.max(0, Math.round((valObj / defaultMax) * 100))) : 0;
                    return { text: defaultMax > 0 ? `${valObj}/${defaultMax}` : `${valObj}`, pct };
                }
            }
        }
        return null;
    };

    const spotKeys = [
        "system.spotlight",
        "system.resources.spotlight",
        "system.actionTokens",
        "system.resources.actionTokens",
        "system.tokens",
        "flags.daggerheart.spotlight",
        "flags.daggerheart.actionTokens"
    ];

    const collectRows = () => {
        const combatants = game.combat?.combatants ?? [];
        return game.users
            .filter((u) => !u.isGM && u.character && (!onlineOnly || u.active))
            .map((u) => {
                const a = u.character;
                const s = a.system ?? {};
                const combatant = combatants.find((c) => c.actorId === a.id || c.actor?.id === a.id);
                const spot = combatant ? getStat([combatant, a], spotKeys, 3) : null;

                return {
                    actorId: a.id,
                    online: u.active,
                    tooltip: `${u.name} [${a.name}]`,
                    img: a.img || "icons/svg/mystery-man.svg",
                    hp: getStat([s], ["resources.hitPoints", "resources.hp", "hitPoints", "hp"]) ?? { text: "—", pct: 0 },
                    stress: getStat([s], ["resources.stress", "stress"]) ?? { text: "—", pct: 0 },
                    armor: getStat([s], ["resources.armorSlots", "resources.armor", "armorSlots", "armor"]) ?? { text: "—", pct: 0 },
                    hope: getStat([s], ["resources.hope", "hope"], 6) ?? { text: "—", pct: 0 },
                    spot
                };
            });
    };

    const barCell = (stat, color, pad, colWidth, sep = false) => {
        const wStyle = colWidth ? `width:${colWidth}px;` : "";
        const sepStyle = sep ? "border-left:2px solid rgba(255,255,255,0.28);padding-left:7px;" : "";
        if (!stat) {
            return `<td style="padding:${pad};${wStyle}${sepStyle}text-align:center;opacity:0.45;">—</td>`;
        }
        return `
  <td style="padding:${pad};${wStyle}${sepStyle}">
    <div style="position:relative;background:rgba(255,255,255,0.08);border:1px solid rgba(255,255,255,0.16);border-radius:3px;height:20px;line-height:18px;text-align:center;overflow:hidden;font-weight:bold;color:#fff;text-shadow:0 1px 2px #000;">
      <div style="position:absolute;inset:0 auto 0 0;width:${stat.pct}%;background:${color};opacity:0.68;"></div>
      <span style="position:relative;z-index:1;">${stat.text}</span>
    </div>
  </td>`;
    };

    const buildTable = (rows, imgSize, includeSpotlight, fullWidth) => {
        const pad = fullWidth ? "2px 3px" : "4px 5px";
        const fontSize = fullWidth ? "0.84em" : "0.92em";
        const colW = fullWidth ? null : 56;
        const tableStyle = fullWidth
            ? `width:100%;border-collapse:collapse;font-size:${fontSize};table-layout:fixed;`
            : `width:auto;border-collapse:collapse;font-size:${fontSize};`;

        const trs = rows
            .map((r) => {
                const tip = esc(r.tooltip);
                // In the dialog, dim players who are offline (only visible when "online only" is off)
                const dim = !fullWidth && r.online === false ? "opacity:0.5;" : "";
                return `
    <tr style="border-bottom:1px solid rgba(255,255,255,0.1);${dim}">
      <td style="padding:${pad};width:${imgSize + 6}px;" title="${tip}">
        <img src="${esc(r.img)}" alt="${tip}" width="${imgSize}" height="${imgSize}"
             style="width:${imgSize}px;height:${imgSize}px;object-fit:cover;border-radius:4px;border:1px solid rgba(255,255,255,0.3);display:block;cursor:help;" />
      </td>
      ${barCell(r.hp, "#c0392b", pad, colW)}
      ${barCell(r.stress, "#8e44ad", pad, colW)}
      ${barCell(r.armor, "#2980b9", pad, colW)}
      ${barCell(r.hope, "#d4ac0d", pad, colW)}
      ${includeSpotlight ? barCell(r.spot, "#d35400", pad, colW, true) : ""}
    </tr>`;
            })
            .join("");

        const thW = colW ? `width:${colW}px;` : "";
        const thSep = "border-left:2px solid rgba(255,255,255,0.28);padding-left:7px;";
        return `
  <table style="${tableStyle}">
    <thead>
      <tr style="border-bottom:1px solid rgba(255,255,255,0.25);">
        <th style="padding:${pad};width:${imgSize + 8}px;"></th>
        <th style="padding:${pad};${thW}text-align:center;" title="Hit Points"><i class="fa-solid fa-heart" style="color:#e74c3c;"></i></th>
        <th style="padding:${pad};${thW}text-align:center;" title="Stress"><i class="fa-solid fa-bolt" style="color:#9b59b6;"></i></th>
        <th style="padding:${pad};${thW}text-align:center;" title="Armor"><i class="fa-solid fa-shield" style="color:#3498db;"></i></th>
        <th style="padding:${pad};${thW}text-align:center;" title="Hope"><i class="fa-solid fa-sparkles" style="color:#f1c40f;"></i></th>
        ${includeSpotlight ? `<th style="padding:${pad};${thW}${thSep}text-align:center;" title="Spotlight Tokens"><i class="fa-solid fa-sun" style="color:#e67e22;"></i></th>` : ""}
      </tr>
    </thead>
    <tbody>${trs}</tbody>
  </table>`;
    };

    const renderDialogHtml = (rows) => {
        if (!rows.length) {
            return `<p style="margin:8px 4px;opacity:0.75;">${onlineOnly
                ? "No online players currently have assigned characters."
                : "No players currently have assigned characters."
                }</p>`;
        }
        const showSpot = rows.some((r) => r.spot !== null);
        return buildTable(rows, 34, showSpot, false);
    };

    // ---- Initial content ----
    const initialRows = collectRows();
    trackedActorIds = new Set(initialRows.map((r) => r.actorId));
    lastHtml = renderDialogHtml(initialRows);

    const smallBtn = "width:auto;height:22px;min-height:22px;line-height:1;font-size:11px;padding:0 8px;margin:0;";
    const content = `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:14px;margin-bottom:4px;font-size:0.85em;">
      <label style="display:flex;align-items:center;gap:5px;margin:0;cursor:pointer;" title="Show only players who are currently connected">
        <input type="checkbox" id="dh-online-only" ${onlineOnly ? "checked" : ""} style="margin:0;" />
        Online players only
      </label>
      <button type="button" id="dh-send-chat" style="${smallBtn}">
        <i class="fa-solid fa-comment"></i> Send to Chat
      </button>
    </div>
    <div id="dh-party-wrap">${lastHtml}</div>`;

    // ---- Live refresh ----
    const refresh = (force = false) => {
        const root = dialog.element;
        const wrap = root?.querySelector("#dh-party-wrap");
        if (!wrap) return;

        const rows = collectRows();
        trackedActorIds = new Set(rows.map((r) => r.actorId));
        const html = renderDialogHtml(rows);
        if (!force && html === lastHtml) return; // nothing visible changed

        lastHtml = html;
        wrap.innerHTML = html;
        dialog.setPosition({ width: "auto", height: "auto" });
    };
    const refreshSoon = foundry.utils.debounce(() => refresh(), 100);

    const dialog = new DialogV2({
        id: DIALOG_ID,
        window: { title: "Party Status", icon: "fa-solid fa-users-viewfinder" },
        position: { width: "auto" },
        content,
        buttons: [{ action: "close", label: "Close", icon: "fa-solid fa-xmark", default: true }]
    });

    // ---- Hooks: registered now, removed on close ----
    const registered = [];
    const on = (name, fn) => registered.push([name, Hooks.on(name, fn)]);

    // Character resources
    on("updateActor", (actor) => {
        if (trackedActorIds.has(actor.id)) refreshSoon();
    });
    // Items on those characters (armor marks etc.)
    for (const name of ["createItem", "updateItem", "deleteItem"]) {
        on(name, (item) => {
            if (trackedActorIds.has(item.parent?.id)) refreshSoon();
        });
    }
    // Character assignment changes and players connecting / disconnecting
    on("updateUser", () => refreshSoon());
    on("userConnected", () => refreshSoon());
    // Combat (spotlight tokens come from the combatant)
    for (const name of [
        "createCombat", "updateCombat", "deleteCombat",
        "createCombatant", "updateCombatant", "deleteCombatant"
    ]) {
        on(name, () => refreshSoon());
    }

    dialog.addEventListener("close", () => {
        for (const [name, id] of registered) Hooks.off(name, id);
        registered.length = 0;
    });

    // ---- Controls ----
    dialog.addEventListener("render", () => {
        const root = dialog.element;
        if (!root) return;

        root.querySelector("#dh-online-only")?.addEventListener("change", (e) => {
            onlineOnly = e.currentTarget.checked;
            refresh(true);
        });

        root.querySelector("#dh-send-chat")?.addEventListener("click", async () => {
            const rows = collectRows();
            if (!rows.length) {
                ui.notifications.warn("No players to report.");
                return;
            }
            const chatHtml = `
        <div style="background:#181c24;color:#f1f2f6;border:1px solid rgba(255,255,255,0.2);border-radius:5px;padding:5px 6px;">
          <div style="font-weight:bold;font-size:0.9em;margin-bottom:3px;border-bottom:1px solid rgba(255,255,255,0.15);padding-bottom:2px;">
            <i class="fa-solid fa-compass"></i> Crew Status
          </div>
          ${buildTable(rows, 22, false, true)}
        </div>`;
            await ChatMessage.create({
                speaker: { alias: "Crew Ledger" },
                content: chatHtml
            });
        });
    });

    await dialog.render({ force: true });
})();