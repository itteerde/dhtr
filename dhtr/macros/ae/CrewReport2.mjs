/**
 * Party Status (with Companions & NPC Officers) – Foundry VTT v14 macro (Daggerheart)
 *
 *  - Updates live: hooks are registered when the dialog opens and removed when it closes.
 *  - "Online players only" switches between online-only and all players.
 *  - PCs are sorted alphabetically by character name.
 *  - Companions (type: "companion" in the COMPANIONS folder) appear directly beneath their
 *    partner PC (matched via .system.partner.id), indented with a subtle tree connector,
 *    showing only their Stress bar.
 *  - "NPC Officers" shows a separate section below the players with the Actors found in the
 *    Actor folder named NPC_FOLDER (sorted alphabetically), showing only HP and Stress.
 *  - Running the macro again while the dialog is open just brings it to the front.
 *
 * img: 'icons/sundries/documents/document-sealed-signatures-red.webp'
 */

const ONLINE_ONLY_DEFAULT = false;      // initial state of "Online players only"
const SHOW_NPCS_DEFAULT = false;        // initial state of "NPC Officers"
const NPC_FOLDER = "NPC Officers";      // name of the Actor folder for NPC Officers
const COMPANIONS = "Companions";        // name of the Actor folder for Companions

(async () => {
    const { DialogV2 } = foundry.applications.api;
    const DIALOG_ID = "dh-party-status-npcs";

    const existing = foundry.applications.instances.get(DIALOG_ID);
    if (existing) {
        existing.bringToFront();
        return;
    }

    let onlineOnly = ONLINE_ONLY_DEFAULT;
    let showNpcs = SHOW_NPCS_DEFAULT;
    let trackedActorIds = new Set();
    let lastHtml = "";
    let lastLayoutKey = "";

    const esc = (s) => foundry.utils.escapeHTML(String(s ?? ""));

    const getStat = (objs, keys, defaultMax = 0) => {
        for (const obj of objs) {
            if (!obj) continue;
            for (const k of keys) {
                const valObj = foundry.utils.getProperty(obj, k);
                if (valObj && typeof valObj === "object" && "value" in valObj) {
                    const val = Number(valObj.value) || 0;
                    const max = Number(valObj.max) || defaultMax;
                    if (max <= 0 && val <= 0) return null;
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

    /** Collects all Actors across any Actor folders matching `folderName`. */
    const getActorsInNamedFolders = (folderName) => {
        if (!folderName) return { found: false, actors: [] };
        const folders = game.folders.filter((f) => f.type === "Actor" && f.name === folderName);
        if (!folders.length) return { found: false, actors: [] };
        return { found: true, actors: folders.flatMap((f) => f.contents) };
    };

    /** Resolves companion Actors in COMPANIONS linked to a given PC Actor via .system.partner.id. */
    const findCompanionsFor = (pcActor, companionActors) => {
        return companionActors
            .filter((a) => a.type === "companion" && a.system?.partner?.id === pcActor.id)
            .sort((a, b) => a.name.localeCompare(b.name));
    };

    /** Collects the player rows (with nested companions) and (optionally) NPC Officer rows. */
    const collectData = () => {
        const combatants = game.combat?.combatants ?? [];
        const companionActors = COMPANIONS
            ? getActorsInNamedFolders(COMPANIONS).actors
            : game.actors.contents;

        const rowFor = (a, tooltip, online, kind = "pc") => {
            const s = a.system ?? {};
            const combatant = combatants.find((c) => c.actorId === a.id || c.actor?.id === a.id);
            const isPc = kind === "pc";
            const isCompanion = kind === "companion";
            const spot = isPc && combatant ? getStat([combatant, a], spotKeys, 3) : null;

            return {
                actorId: a.id,
                kind,
                online,
                tooltip,
                img: a.img || "icons/svg/mystery-man.svg",
                hp: isCompanion
                    ? null
                    : (getStat([s], ["resources.hitPoints", "resources.hp", "hitPoints", "hp"]) ?? { text: "—", pct: 0 }),
                stress: getStat([s], ["resources.stress", "stress"]) ?? { text: "—", pct: 0 },
                armor: isPc
                    ? (getStat([s], ["resources.armorSlots", "resources.armor", "armorSlots", "armor"]) ?? { text: "—", pct: 0 })
                    : null,
                hope: isPc
                    ? (getStat([s], ["resources.hope", "hope"], 6) ?? { text: "—", pct: 0 })
                    : null,
                spot
            };
        };

        const pcs = [];
        const assignedCompanionIds = new Set();

        const users = game.users
            .filter((u) => !u.isGM && u.character && (!onlineOnly || u.active))
            .sort((a, b) => a.character.name.localeCompare(b.character.name));

        for (const u of users) {
            const pc = u.character;
            pcs.push(rowFor(pc, `${u.name} [${pc.name}]`, u.active, "pc"));

            for (const comp of findCompanionsFor(pc, companionActors)) {
                if (assignedCompanionIds.has(comp.id)) continue;
                assignedCompanionIds.add(comp.id);
                pcs.push(rowFor(comp, `${comp.name} (${pc.name}’s Companion)`, u.active, "companion"));
            }
        }

        let npc = null;
        if (showNpcs) {
            const { found, actors: folderActors } = getActorsInNamedFolders(NPC_FOLDER);
            const pcIds = new Set(pcs.map((r) => r.actorId));
            const actors = found
                ? folderActors
                    .filter((a) => (a.type === "character" || a.type === "adversary") && !pcIds.has(a.id))
                    .sort((a, b) => a.name.localeCompare(b.name))
                : [];
            npc = {
                title: NPC_FOLDER,
                rows: actors.map((a) => rowFor(a, a.name, undefined, "npc")),
                note: !found
                    ? `Actor folder “${NPC_FOLDER}” not found.`
                    : actors.length
                        ? ""
                        : `No character or adversary actors in “${NPC_FOLDER}”.`
            };
        }

        return { pcs, npc };
    };

    const barCell = (stat, color, pad, colWidth, sep = false) => {
        const wStyle = colWidth ? `width:${colWidth}px;` : "";
        const sepStyle = sep ? "border-left:2px solid rgba(255,255,255,0.28);padding-left:7px;" : "";
        if (!stat) {
            return `<td style="padding:${pad};${wStyle}${sepStyle}text-align:center;opacity:0.35;">—</td>`;
        }
        return `
  <td style="padding:${pad};${wStyle}${sepStyle}">
    <div style="position:relative;background:rgba(255,255,255,0.08);border:1px solid rgba(255,255,255,0.16);border-radius:3px;height:20px;line-height:18px;text-align:center;overflow:hidden;font-weight:bold;color:#fff;text-shadow:0 1px 2px #000;">
      <div style="position:absolute;inset:0 auto 0 0;width:${stat.pct}%;background:${color};opacity:0.68;"></div>
      <span style="position:relative;z-index:1;">${esc(stat.text)}</span>
    </div>
  </td>`;
    };

    const buildTable = (data, imgSize, fullWidth) => {
        const { pcs, npc } = data;
        const allRows = [...pcs, ...(npc?.rows ?? [])];
        const includeSpotlight = !fullWidth && allRows.some((r) => r.spot !== null);
        const cols = 5 + (includeSpotlight ? 1 : 0);

        const pad = fullWidth ? "2px 3px" : "4px 5px";
        const fontSize = fullWidth ? "0.84em" : "0.92em";
        const colW = fullWidth ? null : 56;
        const tableStyle = fullWidth
            ? `width:100%;border-collapse:collapse;font-size:${fontSize};table-layout:fixed;`
            : `width:auto;border-collapse:collapse;font-size:${fontSize};`;

        const trFor = (r) => {
            const tip = esc(r.tooltip);
            const isComp = r.kind === "companion";
            const dim = !fullWidth && r.online === false ? "opacity:0.5;" : "";
            const rowBg = isComp ? "background:rgba(255,255,255,0.03);" : "";
            const rowPad = isComp ? (fullWidth ? "1px 3px" : "2px 5px") : pad;
            const avatarSize = isComp ? Math.round(imgSize * 0.72) : imgSize;

            const avatarCell = isComp
                ? `<td style="padding:${rowPad};width:${imgSize + 6}px;" title="${tip}">
                     <div style="display:flex;align-items:center;justify-content:flex-end;gap:3px;">
                       <span style="opacity:0.55;font-size:0.9em;line-height:1;">└</span>
                       <img src="${esc(r.img)}" alt="${tip}" width="${avatarSize}" height="${avatarSize}"
                            style="width:${avatarSize}px;height:${avatarSize}px;object-fit:cover;border-radius:50%;border:1px solid rgba(255,255,255,0.3);display:block;cursor:help;" />
                     </div>
                   </td>`
                : `<td style="padding:${rowPad};width:${imgSize + 6}px;" title="${tip}">
                     <img src="${esc(r.img)}" alt="${tip}" width="${avatarSize}" height="${avatarSize}"
                          style="width:${avatarSize}px;height:${avatarSize}px;object-fit:cover;border-radius:4px;border:1px solid rgba(255,255,255,0.3);display:block;cursor:help;" />
                   </td>`;

            return `
    <tr style="border-bottom:1px solid rgba(255,255,255,0.1);${dim}${rowBg}">
      ${avatarCell}
      ${barCell(r.hp, "#c0392b", rowPad, colW)}
      ${barCell(r.stress, "#8e44ad", rowPad, colW)}
      ${barCell(r.armor, "#2980b9", rowPad, colW)}
      ${barCell(r.hope, "#d4ac0d", rowPad, colW)}
      ${includeSpotlight ? barCell(r.spot, "#d35400", rowPad, colW, true) : ""}
    </tr>`;
        };

        const sectionRow = (title) => `
    <tr>
      <td colspan="${cols}" style="padding:8px 4px 3px;font-size:0.8em;font-weight:bold;text-transform:uppercase;letter-spacing:0.06em;opacity:0.75;border-bottom:1px solid rgba(255,255,255,0.25);">
        ${esc(title)}
      </td>
    </tr>`;

        const noteRow = (text) => `
    <tr>
      <td colspan="${cols}" style="padding:4px;font-size:0.85em;opacity:0.7;">${esc(text)}</td>
    </tr>`;

        let body = pcs.map(trFor).join("");
        if (npc) {
            body += sectionRow(npc.title);
            body += npc.rows.length ? npc.rows.map(trFor).join("") : noteRow(npc.note);
        }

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
    <tbody>${body}</tbody>
  </table>`;
    };

    const renderDialogHtml = (data) => {
        const nothingToShow = !data.pcs.length && !data.npc?.rows.length;
        if (nothingToShow) {
            const pcMsg = onlineOnly
                ? "No online players currently have assigned characters."
                : "No players currently have assigned characters.";
            return `<p style="margin:8px 4px;opacity:0.75;">${pcMsg}${data.npc ? `<br>${esc(data.npc.note)}` : ""
                }</p>`;
        }
        return buildTable(data, 34, false);
    };

    const trackIds = (data) => {
        trackedActorIds = new Set([...data.pcs, ...(data.npc?.rows ?? [])].map((r) => r.actorId));
    };

    const computeLayoutKey = (data) => {
        const hasSpot = [...data.pcs, ...(data.npc?.rows ?? [])].some((r) => r.spot !== null);
        return `${data.pcs.length}:${data.npc?.rows.length ?? -1}:${hasSpot}`;
    };

    // ---- Initial content ----
    const initialData = collectData();
    trackIds(initialData);
    lastHtml = renderDialogHtml(initialData);
    lastLayoutKey = computeLayoutKey(initialData);

    const smallBtn = "width:auto;height:22px;min-height:22px;line-height:1;font-size:11px;padding:0 8px;margin:0;";
    const checkLabel = "display:flex;align-items:center;gap:5px;margin:0;cursor:pointer;";
    const content = `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:14px;margin-bottom:4px;font-size:0.85em;">
      <div style="display:flex;align-items:center;gap:14px;">
        <label style="${checkLabel}" title="Show only players who are currently connected">
          <input type="checkbox" id="dh-online-only" ${onlineOnly ? "checked" : ""} style="margin:0;" />
          Online players only
        </label>
        <label style="${checkLabel}" title="Show actors from the “${esc(NPC_FOLDER)}” folder below the players">
          <input type="checkbox" id="dh-show-npcs" ${showNpcs ? "checked" : ""} style="margin:0;" />
          ${esc(NPC_FOLDER)}
        </label>
      </div>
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

        const data = collectData();
        trackIds(data);
        const html = renderDialogHtml(data);
        if (!force && html === lastHtml) return;

        const layoutKey = computeLayoutKey(data);
        lastHtml = html;
        wrap.innerHTML = html;

        if (layoutKey !== lastLayoutKey) {
            lastLayoutKey = layoutKey;
            dialog.setPosition({ width: "auto", height: "auto" });
        }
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
    const cleanupHooks = () => {
        for (const [name, id] of registered) Hooks.off(name, id);
        registered.length = 0;
    };

    on("updateActor", (actor, changes) => {
        if (trackedActorIds.has(actor.id)) return refreshSoon();
        if (actor.type === "companion") return refreshSoon();
        if (showNpcs && foundry.utils.hasProperty(changes, "folder")) refreshSoon();
    });
    for (const name of ["createActor", "deleteActor"]) {
        on(name, (actor) => {
            if (showNpcs || actor?.type === "companion") refreshSoon();
        });
    }
    for (const name of ["createFolder", "updateFolder", "deleteFolder"]) {
        on(name, () => {
            if (showNpcs || COMPANIONS) refreshSoon();
        });
    }
    for (const name of ["createItem", "updateItem", "deleteItem"]) {
        on(name, (item) => {
            if (trackedActorIds.has(item.parent?.id)) refreshSoon();
        });
    }
    for (const name of ["createActiveEffect", "updateActiveEffect", "deleteActiveEffect"]) {
        on(name, (effect) => {
            if (trackedActorIds.has(effect.parent?.id)) refreshSoon();
        });
    }
    on("updateUser", (_user, changes) => {
        if ("character" in changes || "name" in changes || "active" in changes) refreshSoon();
    });
    on("userConnected", () => refreshSoon());
    for (const name of [
        "createCombat", "updateCombat", "deleteCombat",
        "createCombatant", "updateCombatant", "deleteCombatant"
    ]) {
        on(name, () => refreshSoon());
    }

    dialog.addEventListener("close", cleanupHooks);

    // ---- Controls ----
    dialog.addEventListener("render", () => {
        const root = dialog.element;
        if (!root || root.dataset.dhBound) return;
        root.dataset.dhBound = "1";

        root.addEventListener("change", (e) => {
            if (e.target.id === "dh-online-only") {
                onlineOnly = e.target.checked;
                refresh(true);
            } else if (e.target.id === "dh-show-npcs") {
                showNpcs = e.target.checked;
                refresh(true);
            }
        });

        root.addEventListener("click", async (e) => {
            if (!e.target.closest("#dh-send-chat")) return;
            const data = collectData();
            if (!data.pcs.length && !data.npc?.rows.length) {
                ui.notifications.warn("Nothing to report.");
                return;
            }
            const chatHtml = `
        <div style="background:#181c24;color:#f1f2f6;border:1px solid rgba(255,255,255,0.2);border-radius:5px;padding:5px 6px;">
          <div style="font-weight:bold;font-size:0.9em;margin-bottom:3px;border-bottom:1px solid rgba(255,255,255,0.15);padding-bottom:2px;">
            <i class="fa-solid fa-compass"></i> Crew Status
          </div>
          ${buildTable(data, 22, true)}
        </div>`;
            try {
                await ChatMessage.create({
                    speaker: { alias: "Crew Ledger" },
                    content: chatHtml
                });
            } catch (err) {
                console.error("Party Status | Failed to post to chat:", err);
                ui.notifications.error("Could not send Party Status to chat.");
            }
        });
    });

    try {
        await dialog.render({ force: true });
    } catch (err) {
        cleanupHooks();
        throw err;
    }
})();