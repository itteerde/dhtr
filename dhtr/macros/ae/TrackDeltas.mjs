/**
 * Multi-Actor Live Resource Delta Tracker (Hybrid Persistence) – Foundry VTT v14 macro (Daggerheart)
 *
 *  - Starts empty; "Add Selected" adds controlled tokens and "Add Targeted" adds targeted tokens
 *    (allowing non-GM players to track enemies or allies they don't own).
 *  - Keyed by actor UUID so multiple unlinked tokens of the same base actor track independently.
 *  - Hybrid baseline storage:
 *      • Linked + Owned actors (`!actor.isToken && actor.isOwner`) persist baselines in the
 *        actor flag `world.ResourceDeltaBaseline`.
 *      • Unlinked token actors (`actor.isToken`) and unowned actors (`!actor.isOwner`) safely
 *        fall back to session-only memory while the dialog is open.
 *  - Tracks deltas since the last reset per actor type:
 *      • character  → HP, Stress, Armor, Hope
 *      • adversary  → HP, Stress
 *      • companion  → Stress
 *  - Includes per-row Reset & Remove buttons, plus a "Reset All" button at the bottom.
 *
 * img: 'icons/tools/navigation/hourglass-yellow.webp'
 */

(async () => {
    const { DialogV2 } = foundry.applications.api;
    const DIALOG_ID = "dh-multi-delta-tracker";
    const FLAG_SCOPE = "world";
    const FLAG_KEY = "ResourceDeltaBaseline";

    const existing = foundry.applications.instances.get(DIALOG_ID);
    if (existing) {
        existing.bringToFront();
        return;
    }

    const esc = (s) => foundry.utils.escapeHTML(String(s ?? ""));

    /** Ordered list of tracked actor UUIDs and fallback session baselines. */
    const trackedUuids = [];
    const localBaselines = new Map(); // actor.uuid -> { hp, stress, armor, hope }
    let lastHtml = "";

    const readStatVal = (actor, keys) => {
        const sources = [actor.system, actor.getRollData?.()];
        for (const src of sources) {
            if (!src) continue;
            for (const k of keys) {
                const valObj = foundry.utils.getProperty(src, k);
                if (valObj && typeof valObj === "object" && "value" in valObj) {
                    return Number(valObj.value) || 0;
                }
                if (typeof valObj === "number") {
                    return valObj;
                }
            }
        }
        return 0;
    };

    const getCurrentSnapshot = (actor) => ({
        hp: readStatVal(actor, ["resources.hitPoints", "resources.hp", "hitPoints", "hp"]),
        stress: readStatVal(actor, ["resources.stress", "stress"]),
        armor: readStatVal(actor, ["armorScore", "resources.armorSlots", "resources.armor", "armorSlots", "armor"]),
        hope: readStatVal(actor, ["resources.hope", "hope"])
    });

    const getTrackedFields = (actor) => {
        if (actor.type === "character") return ["hp", "stress", "armor", "hope"];
        if (actor.type === "adversary") return ["hp", "stress"];
        if (actor.type === "companion") return ["stress"];
        return ["hp", "stress"];
    };

    const getDisplayInfo = (actor) => {
        const tokenDoc = actor.token;
        const name = tokenDoc?.name || actor.name;
        const img = actor.img || tokenDoc?.texture?.src || "icons/svg/mystery-man.svg";
        return { name, img, isUnlinked: Boolean(actor.isToken) };
    };

    /** Only linked world actors that the current user owns should persist flags. */
    const canPersistFlag = (actor) => Boolean(actor && !actor.isToken && actor.isOwner);

    const getBaseline = (actor) => {
        if (canPersistFlag(actor)) {
            const flagData = actor.getFlag(FLAG_SCOPE, FLAG_KEY);
            if (flagData && typeof flagData === "object") return flagData;
        }
        return localBaselines.get(actor.uuid) ?? null;
    };

    const setBaseline = async (actor, snapshot = null) => {
        const snap = snapshot ?? getCurrentSnapshot(actor);
        if (canPersistFlag(actor)) {
            try {
                await actor.setFlag(FLAG_SCOPE, FLAG_KEY, snap);
                localBaselines.delete(actor.uuid);
                return;
            } catch (err) {
                console.warn(`Delta Tracker: Flag write failed for ${actor.name}, falling back to session memory.`, err);
            }
        }
        localBaselines.set(actor.uuid, snap);
    };

    const ensureBaseline = async (actor) => {
        if (getBaseline(actor)) return;
        await setBaseline(actor);
    };

    const formatDelta = (current, base, active, isPositiveGood = false) => {
        if (!active || typeof base !== "number" || Number.isNaN(base)) {
            return { text: "—", color: "rgba(255,255,255,0.35)", title: "Not tracked for this actor type" };
        }
        const diff = current - base;
        if (diff === 0) {
            return {
                text: "0",
                color: "rgba(255,255,255,0.65)",
                title: `Unchanged (current: ${current}, baseline: ${base})`
            };
        }
        const sign = diff > 0 ? "+" : "";
        const improved = isPositiveGood ? diff > 0 : diff < 0;
        return {
            text: `${sign}${diff}`,
            color: improved ? "#2ecc71" : "#e74c3c",
            title: `Current: ${current} | Baseline: ${base}`
        };
    };

    const deltaCell = (info, pad) => `
      <td style="padding:${pad};width:52px;text-align:center;" title="${esc(info.title)}">
        <div style="background:rgba(255,255,255,0.08);border:1px solid rgba(255,255,255,0.16);border-radius:3px;height:22px;line-height:20px;font-weight:bold;color:${info.color};">
          ${info.text}
        </div>
      </td>`;

    const buildHtml = () => {
        // Prune deleted actors / deleted unlinked tokens
        for (let i = trackedUuids.length - 1; i >= 0; i--) {
            const actor = fromUuidSync(trackedUuids[i]);
            if (!actor) {
                localBaselines.delete(trackedUuids[i]);
                trackedUuids.splice(i, 1);
            }
        }

        if (!trackedUuids.length) {
            return `
            <p style="margin:12px 6px;opacity:0.75;text-align:center;">
              No actors tracked yet.<br>
              Select or target tokens on the canvas and click <strong>Add Selected</strong> or <strong>Add Targeted</strong>.
            </p>`;
        }

        const pad = "4px 5px";
        const rowsHtml = trackedUuids.map((uuid) => {
            const actor = fromUuidSync(uuid);
            const { name, img, isUnlinked } = getDisplayInfo(actor);
            const fields = getTrackedFields(actor);
            const cur = getCurrentSnapshot(actor);
            const base = getBaseline(actor) ?? cur;
            const persisted = canPersistFlag(actor) && Boolean(actor.getFlag(FLAG_SCOPE, FLAG_KEY));

            const hpInfo = formatDelta(cur.hp, base.hp, fields.includes("hp"), false);
            const stressInfo = formatDelta(cur.stress, base.stress, fields.includes("stress"), false);
            const armorInfo = formatDelta(cur.armor, base.armor, fields.includes("armor"), false);
            const hopeInfo = formatDelta(cur.hope, base.hope, fields.includes("hope"), true);

            let badge = "";
            let modeNote = "saved on actor";
            if (isUnlinked) {
                badge = ` <i class="fa-solid fa-link-slash" style="font-size:0.72em;opacity:0.55;" title="Unlinked token (session-only baseline)"></i>`;
                modeNote = "unlinked token, session-only";
            } else if (!persisted) {
                badge = ` <i class="fa-solid fa-clock" style="font-size:0.72em;opacity:0.55;" title="Not owned (session-only baseline)"></i>`;
                modeNote = "not owned, session-only";
            }

            const tip = `${name} (${actor.type} — ${modeNote})`;

            return `
            <tr style="border-bottom:1px solid rgba(255,255,255,0.1);">
              <td style="padding:${pad};width:40px;" title="${esc(tip)}">
                <img src="${esc(img)}" alt="${esc(name)}" width="32" height="32"
                     style="width:32px;height:32px;object-fit:cover;border-radius:4px;border:1px solid rgba(255,255,255,0.3);display:block;" />
              </td>
              <td style="padding:${pad};max-width:155px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:bold;" title="${esc(tip)}">
                ${esc(name)}${badge}
              </td>
              ${deltaCell(hpInfo, pad)}
              ${deltaCell(stressInfo, pad)}
              ${deltaCell(armorInfo, pad)}
              ${deltaCell(hopeInfo, pad)}
              <td style="padding:${pad};white-space:nowrap;text-align:right;">
                <button type="button" class="dh-row-reset" data-actor-uuid="${esc(uuid)}"
                        title="Reset baseline for ${esc(name)} to current values"
                        style="width:auto;height:22px;min-height:22px;line-height:1;font-size:11px;padding:0 7px;margin:0 2px 0 0;cursor:pointer;">
                  <i class="fa-solid fa-rotate-left"></i> Reset
                </button>
                <button type="button" class="dh-row-remove" data-actor-uuid="${esc(uuid)}"
                        title="Remove ${esc(name)} from tracker"
                        style="width:22px;height:22px;min-height:22px;line-height:1;font-size:11px;padding:0;margin:0;opacity:0.75;cursor:pointer;">
                  <i class="fa-solid fa-xmark"></i>
                </button>
              </td>
            </tr>`;
        }).join("");

        return `
        <table style="width:auto;border-collapse:collapse;font-size:0.92em;">
          <thead>
            <tr style="border-bottom:1px solid rgba(255,255,255,0.25);">
              <th style="padding:${pad};width:40px;"></th>
              <th style="padding:${pad};text-align:left;">Actor</th>
              <th style="padding:${pad};width:52px;text-align:center;" title="Delta Hit Points"><i class="fa-solid fa-heart" style="color:#e74c3c;"></i></th>
              <th style="padding:${pad};width:52px;text-align:center;" title="Delta Stress"><i class="fa-solid fa-bolt" style="color:#9b59b6;"></i></th>
              <th style="padding:${pad};width:52px;text-align:center;" title="Delta Armor"><i class="fa-solid fa-shield" style="color:#3498db;"></i></th>
              <th style="padding:${pad};width:52px;text-align:center;" title="Delta Hope"><i class="fa-solid fa-sparkles" style="color:#f1c40f;"></i></th>
              <th style="padding:${pad};text-align:right;"></th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>`;
    };

    lastHtml = buildHtml();

    const topBtn = "width:auto;height:24px;min-height:24px;line-height:1;font-size:12px;padding:0 9px;margin:0;cursor:pointer;";
    const content = `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:6px;">
      <div style="display:flex;align-items:center;gap:6px;">
        <button type="button" id="dh-add-selected" style="${topBtn}" title="Add actors from your currently selected tokens">
          <i class="fa-solid fa-user-plus"></i> Add Selected
        </button>
        <button type="button" id="dh-add-targeted" style="${topBtn}" title="Add actors from your currently targeted tokens">
          <i class="fa-solid fa-bullseye"></i> Add Targeted
        </button>
      </div>
      <span style="font-size:0.8em;opacity:0.65;">Linked &amp; unlinked tokens</span>
    </div>
    <div id="dh-delta-wrap">${lastHtml}</div>
    <div style="display:flex;justify-content:flex-end;margin-top:8px;padding-top:6px;border-top:1px solid rgba(255,255,255,0.15);">
      <button type="button" id="dh-reset-all" style="${topBtn}">
        <i class="fa-solid fa-rotate-left"></i> Reset All
      </button>
    </div>`;

    const dialog = new DialogV2({
        id: DIALOG_ID,
        window: { title: "Resource Delta Tracker", icon: "fa-solid fa-chart-line" },
        position: { width: "auto" },
        content,
        buttons: [{ action: "close", label: "Close", icon: "fa-solid fa-xmark", default: true }]
    });

    const addFromTokens = async (tokens, emptyWarnMsg, alreadyInfoMsg) => {
        const list = Array.from(tokens ?? []);
        if (!list.length) {
            ui.notifications.warn(emptyWarnMsg);
            return;
        }

        let added = 0;
        for (const token of list) {
            const actor = token.actor;
            if (!actor) continue;
            if (!trackedUuids.includes(actor.uuid)) {
                trackedUuids.push(actor.uuid);
                await ensureBaseline(actor);
                added++;
            }
        }

        if (added > 0) {
            refresh(true);
        } else {
            ui.notifications.info(alreadyInfoMsg);
        }
    };

    const bindRowControls = () => {
        const root = dialog.element;
        if (!root) return;

        root.querySelectorAll(".dh-row-reset").forEach((btn) => {
            btn.addEventListener("click", async (e) => {
                const uuid = e.currentTarget.dataset.actorUuid;
                const actor = fromUuidSync(uuid);
                if (!actor) return;
                await setBaseline(actor);
                refresh(true);
            });
        });

        root.querySelectorAll(".dh-row-remove").forEach((btn) => {
            btn.addEventListener("click", (e) => {
                const uuid = e.currentTarget.dataset.actorUuid;
                const idx = trackedUuids.indexOf(uuid);
                if (idx !== -1) trackedUuids.splice(idx, 1);
                localBaselines.delete(uuid);
                refresh(true);
            });
        });
    };

    const refresh = (force = false) => {
        const wrap = dialog.element?.querySelector("#dh-delta-wrap");
        if (!wrap) return;

        const html = buildHtml();
        if (!force && html === lastHtml) return;

        lastHtml = html;
        wrap.innerHTML = html;
        bindRowControls();
        dialog.setPosition({ width: "auto", height: "auto" });
    };
    const refreshSoon = foundry.utils.debounce(() => refresh(), 80);

    // ---- Hooks ----
    const registered = [];
    const on = (name, fn) => registered.push([name, Hooks.on(name, fn)]);

    on("updateActor", (actor) => {
        if (trackedUuids.includes(actor.uuid)) refreshSoon();
    });
    on("deleteActor", (actor) => {
        if (trackedUuids.includes(actor.uuid)) refreshSoon();
    });
    on("deleteToken", (tokenDoc) => {
        if (tokenDoc.actor && trackedUuids.includes(tokenDoc.actor.uuid)) refreshSoon();
    });
    for (const name of ["createItem", "updateItem", "deleteItem"]) {
        on(name, (item) => {
            if (trackedUuids.includes(item.parent?.uuid)) refreshSoon();
        });
    }

    dialog.addEventListener("close", () => {
        for (const [name, id] of registered) Hooks.off(name, id);
        registered.length = 0;
        localBaselines.clear();
        trackedUuids.length = 0;
    });

    // ---- Static Controls ----
    dialog.addEventListener("render", () => {
        const root = dialog.element;
        if (!root) return;

        root.querySelector("#dh-add-selected")?.addEventListener("click", () =>
            addFromTokens(
                canvas?.tokens?.controlled,
                "Select at least one token on the canvas first.",
                "All selected actors are already in the tracker."
            )
        );

        root.querySelector("#dh-add-targeted")?.addEventListener("click", () =>
            addFromTokens(
                game.user?.targets,
                "Target at least one token on the canvas first.",
                "All targeted actors are already in the tracker."
            )
        );

        root.querySelector("#dh-reset-all")?.addEventListener("click", async () => {
            if (!trackedUuids.length) return;
            for (const uuid of trackedUuids) {
                const actor = fromUuidSync(uuid);
                if (actor) await setBaseline(actor);
            }
            refresh(true);
        });

        bindRowControls();
    });

    await dialog.render({ force: true });
})();