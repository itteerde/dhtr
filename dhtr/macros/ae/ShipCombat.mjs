/**
 * Daggerheart Ship Combat Tracker (DialogV2) - v12
 * GM-Only | Foundry VTT v14
 */

// ==========================================
// CONFIGURATION
// ==========================================
const CONFIRM_CLEAR = true; // Set to false to disable the confirmation popout on Clear
// ==========================================

if (!game.user.isGM) {
    return ui.notifications.warn("Only the GM can run the Ship Combat Tracker.");
}

const { DialogV2 } = foundry.applications.api;

const SETTING_NAMESPACE = "world";
const SETTING_KEY = "ShipCombat";

if (!game.settings.settings.has(`${SETTING_NAMESPACE}.${SETTING_KEY}`)) {
    game.settings.register(SETTING_NAMESPACE, SETTING_KEY, {
        name: "Ship Combat Tracker Data",
        scope: "world",
        config: false,
        type: Object,
        default: { entries: [] }
    });
}

const getCombatData = () =>
    foundry.utils.deepClone(game.settings.get(SETTING_NAMESPACE, SETTING_KEY)) || { entries: [] };

const saveCombatData = async (data) => {
    await game.settings.set(SETTING_NAMESPACE, SETTING_KEY, data);
};

// Resolve TokenDocument & Actor for display/stress (works across scenes)
function resolveEntryDocuments(entry) {
    const scene = game.scenes.get(entry.sceneId) ?? canvas.scene;
    const tokenDoc = scene?.tokens?.get(entry.tokenId) ?? null;
    const actor = tokenDoc?.actor ?? game.actors.get(entry.actorId) ?? null;
    return { tokenDoc, actor };
}

// Find the live Placeable Token on the *currently active* canvas scene
function findActiveSceneToken(entry) {
    if (!canvas?.tokens?.placeables) return null;

    // 1. Exact tokenId match on the current scene (handles unlinked tokens & exact linked instances)
    if (entry.tokenId) {
        const exact = canvas.tokens.get(entry.tokenId);
        if (exact) return exact;
    }

    // 2. If unlinked, do NOT fall back to a different unlinked token of the same base actor
    if (entry.actorLink === false) return null;

    // 3. For linked actors (or legacy entries without actorLink flag), find any token of that actor on the current scene
    if (entry.actorId) {
        const linkedTokens = canvas.tokens.placeables.filter(
            t => t.actor?.id === entry.actorId && t.document.actorLink
        );
        if (linkedTokens.length) return linkedTokens[0];
    }

    return null;
}

function getActorStress(actor) {
    const sys = actor?.system ?? {};
    const stressObj =
        sys.stress ??
        sys.resources?.stress ??
        sys.tracks?.stress ??
        { value: 0, max: 6 };

    const value = Number(stressObj.value ?? 0);
    const max = Number(stressObj.max ?? 6) || 1;
    return { value, max };
}

function applyFireOp(current, op) {
    const val = Number(current) || 0;
    if (op === "half") return Math.floor(val / 2);
    if (op === "dec") return Math.max(0, val - 1);
    if (op === "inc") return val + 1;
    if (op === "double") return val * 2;
    return val;
}

const MATH_BTN_STYLE = "flex:0 0 26px; height:26px; padding:0; display:inline-flex; align-items:center; justify-content:center; font-size:12px; font-weight:bold;";

function buildRowsHTML(entries) {
    if (!entries.length) {
        return `<div class="sc-empty" style="text-align:center; padding: 20px; opacity: 0.7;">
      No ships in tracker. Select or target tokens on the scene and click Add above.
    </div>`;
    }

    return entries.map((entry, idx) => {
        const { tokenDoc, actor } = resolveEntryDocuments(entry);
        const activeToken = findActiveSceneToken(entry);
        const isControlled = Boolean(activeToken?.controlled);
        const name = activeToken?.name ?? tokenDoc?.name ?? actor?.name ?? entry.name ?? "Unknown";
        const img = activeToken?.document?.texture?.src ?? tokenDoc?.texture?.src ?? actor?.img ?? "icons/svg/mystery-man.svg";
        const { value, max } = getActorStress(activeToken?.actor ?? actor);
        const pct = Math.min(100, Math.max(0, Math.round((value / max) * 100)));

        const thumbTitle = activeToken
            ? `${name} — Click to select (Shift-click to toggle multi-select)`
            : `${name} (Not on current scene)`;

        const selectionStyle = isControlled
            ? "border:2px solid #ff6400; box-shadow:0 0 6px rgba(255,100,0,0.8);"
            : "border:1px solid var(--color-border-light-tertiary);";

        return `
      <div class="sc-row" data-id="${entry.id ?? idx}" data-index="${idx}" style="display:flex; align-items:center; gap:10px; padding:6px; border-bottom:1px solid var(--color-border-light-tertiary);">
        <button type="button" class="sc-select-token" data-index="${idx}" title="${thumbTitle}" style="flex:0 0 38px; width:38px; height:38px; padding:0; border-radius:4px; overflow:hidden; cursor:${activeToken ? "pointer" : "not-allowed"}; opacity:${activeToken ? "1" : "0.55"}; ${selectionStyle}">
          <img src="${img}" alt="${name}" style="width:100%; height:100%; object-fit:cover; display:block; pointer-events:none;" />
        </button>
        
        <div style="flex:1; min-width:90px; font-weight:bold; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${name}">
          ${name}
        </div>

        <div style="flex:1.2; display:flex; align-items:center; gap:8px;" title="Stress: ${value} / ${max}">
          <span style="font-variant-numeric: tabular-nums; white-space:nowrap;">${value} / ${max}</span>
          <div style="flex:1; height:12px; background:rgba(0,0,0,0.35); border-radius:6px; overflow:hidden; border:1px solid rgba(255,255,255,0.15);">
            <div style="width:${pct}%; height:100%; background:#9b59b6; transition: width 0.2s;"></div>
          </div>
        </div>

        <div style="display:flex; align-items:center; gap:3px;" title="Fire">
          <button type="button" class="sc-fire-mod" data-index="${idx}" data-op="half" title="Halve Fire (÷2)" style="${MATH_BTN_STYLE}">÷2</button>
          <button type="button" class="sc-fire-mod" data-index="${idx}" data-op="dec" title="Decrease Fire (−1)" style="${MATH_BTN_STYLE}">−1</button>
          <i class="fa-solid fa-fire" style="color:#e67e22; margin:0 2px;"></i>
          <input type="number" class="sc-fire-input" data-index="${idx}" value="${entry.fire ?? 0}" min="0" style="width:46px; text-align:center;" />
          <button type="button" class="sc-fire-mod" data-index="${idx}" data-op="inc" title="Increase Fire (+1)" style="${MATH_BTN_STYLE}">+1</button>
          <button type="button" class="sc-fire-mod" data-index="${idx}" data-op="double" title="Double Fire (×2)" style="${MATH_BTN_STYLE}">×2</button>
        </div>

        <button type="button" class="sc-remove-btn" data-index="${idx}" title="Remove" style="flex:0 0 28px; height:28px; padding:0;">
          <i class="fa-solid fa-trash"></i>
        </button>
      </div>
    `;
    }).join("");
}

function buildChatCardHTML(entries) {
    const rows = entries.map(entry => {
        const { tokenDoc, actor } = resolveEntryDocuments(entry);
        const activeToken = findActiveSceneToken(entry);
        const name = activeToken?.name ?? tokenDoc?.name ?? actor?.name ?? entry.name ?? "Unknown";
        const img = activeToken?.document?.texture?.src ?? tokenDoc?.texture?.src ?? actor?.img ?? "icons/svg/mystery-man.svg";
        const { value, max } = getActorStress(activeToken?.actor ?? actor);
        const pct = Math.min(100, Math.max(0, Math.round((value / max) * 100)));
        const fire = Number(entry.fire) || 0;

        return `
      <div style="display:flex; align-items:center; gap:6px; padding:3px 0; border-bottom:1px solid rgba(128,128,128,0.25);">
        <img src="${img}" style="width:24px; height:24px; object-fit:cover; border-radius:3px; flex:0 0 24px; border:none;" />
        <div style="flex:1; min-width:60px; font-weight:bold; font-size:12px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${name}">
          ${name}
        </div>
        <div style="display:flex; align-items:center; gap:4px; flex:0 0 82px;" title="Stress: ${value} / ${max}">
          <span style="font-size:11px; font-variant-numeric:tabular-nums; white-space:nowrap;">${value}/${max}</span>
          <div style="flex:1; height:8px; background:rgba(0,0,0,0.35); border-radius:4px; overflow:hidden;">
            <div style="width:${pct}%; height:100%; background:#9b59b6;"></div>
          </div>
        </div>
        <div style="display:flex; align-items:center; gap:3px; flex:0 0 38px; justify-content:flex-end; font-size:12px; font-weight:bold;" title="Fire">
          <i class="fa-solid fa-fire" style="color:#e67e22;"></i>
          <span style="font-variant-numeric:tabular-nums;">${fire}</span>
        </div>
      </div>
    `;
    }).join("");

    return `
    <div class="daggerheart-ship-combat-card" style="font-size:12px;">
      <div style="display:flex; align-items:center; justify-content:space-between; font-weight:bold; padding-bottom:4px; margin-bottom:2px; border-bottom:1px solid rgba(128,128,128,0.4);">
        <span><i class="fa-solid fa-anchor"></i> Ship Combat Status</span>
        <span style="font-size:10px; opacity:0.75;">Stress / Fire</span>
      </div>
      ${rows}
    </div>
  `;
}

async function openShipCombatDialog() {
    let state = getCombatData();
    let updateHookId = null;
    let sceneHookId = null;
    let controlHookId = null;

    const contentHTML = `
    <div id="ship-combat-tracker" style="display:flex; flex-direction:column; gap:8px; min-width:560px;transform: scaleX(-1);transform: scaleY(-1);">
      <div style="display:flex; gap:6px; justify-content:space-between; padding-bottom:6px; border-bottom:1px solid var(--color-border-light-primary);">
        <div style="display:flex; gap:6px;">
          <button type="button" class="sc-add-selected"><i class="fa-solid fa-object-group"></i> Add Selected</button>
          <button type="button" class="sc-add-targeted"><i class="fa-solid fa-crosshairs"></i> Add Targeted</button>
        </div>
        <div style="display:flex; gap:6px;">
          <button type="button" class="sc-post-chat" title="Post compact ship combat status to chat"><i class="fa-solid fa-comment-dots"></i> Post to Chat</button>
          <button type="button" class="sc-clear-all" style="color:#e74c3c;"><i class="fa-solid fa-broom"></i> Clear</button>
        </div>
      </div>

      <div class="sc-list" style="max-height:400px; overflow-y:auto;">
        ${buildRowsHTML(state.entries)}
      </div>

      <div class="sc-bulk-bar" style="display:flex; align-items:center; justify-content:space-between; gap:10px; padding:8px 6px 2px 6px; margin-top:2px; border-top:1px solid var(--color-border-light-primary);">
        <div style="display:flex; align-items:center; gap:6px;">
          <button type="button" class="sc-select-all" title="Select all tracked ships on current scene"><i class="fa-solid fa-check-double"></i> Select All</button>
          <button type="button" class="sc-deselect-all" title="Deselect all tokens on scene"><i class="fa-regular fa-square"></i> Deselect All</button>
        </div>

        <div style="display:flex; align-items:center; gap:3px; padding-right:38px;" title="Apply Fire math to all currently selected ships">
          <span style="font-size:12px; opacity:0.8; margin-right:4px;">Selected:</span>
          <button type="button" class="sc-bulk-fire-mod" data-op="half" title="Halve Fire on selected (÷2)" style="${MATH_BTN_STYLE}">÷2</button>
          <button type="button" class="sc-bulk-fire-mod" data-op="dec" title="Decrease Fire on selected (−1)" style="${MATH_BTN_STYLE}">−1</button>
          <i class="fa-solid fa-fire" style="color:#e67e22; margin:0 6px;"></i>
          <button type="button" class="sc-bulk-fire-mod" data-op="inc" title="Increase Fire on selected (+1)" style="${MATH_BTN_STYLE}">+1</button>
          <button type="button" class="sc-bulk-fire-mod" data-op="double" title="Double Fire on selected (×2)" style="${MATH_BTN_STYLE}">×2</button>
        </div>
      </div>
    </div>
  `;

    const dialog = new DialogV2({
        window: { title: "Daggerheart — Ship Combat", resizable: true },
        content: contentHTML,
        buttons: [
            {
                action: "close",
                label: "Close",
                default: true
            }
        ]
    });

    dialog.addEventListener("render", () => {
        const html = dialog.element;
        const listEl = html.querySelector(".sc-list");

        const refreshUI = () => {
            listEl.innerHTML = buildRowsHTML(state.entries);
            bindRowListeners();
        };

        const syncSelectionHighlights = () => {
            listEl.querySelectorAll(".sc-select-token").forEach(btn => {
                const idx = Number(btn.dataset.index);
                const entry = state.entries[idx];
                const activeToken = entry ? findActiveSceneToken(entry) : null;
                if (activeToken?.controlled) {
                    btn.style.border = "2px solid #ff6400";
                    btn.style.boxShadow = "0 0 6px rgba(255,100,0,0.8)";
                } else {
                    btn.style.border = "1px solid var(--color-border-light-tertiary)";
                    btn.style.boxShadow = "none";
                }
            });
        };

        const syncAndRender = async () => {
            await saveCombatData(state);
            refreshUI();
        };

        const addSceneTokens = async (tokens) => {
            if (!canvas?.scene) return ui.notifications.warn("No active scene found.");
            if (!tokens.length) return ui.notifications.info("No tokens selected or targeted on the scene.");

            let added = 0;
            for (const t of tokens) {
                if (!t.actor) {
                    ui.notifications.warn(`Token "${t.name}" has no linked Actor and was skipped.`);
                    continue;
                }
                const isLinked = Boolean(t.document.actorLink);
                const exists = state.entries.some(e =>
                    isLinked
                        ? e.actorId === t.actor.id
                        : e.tokenId === t.id && e.sceneId === canvas.scene.id
                );

                if (!exists) {
                    state.entries.push({
                        id: foundry.utils.randomID(),
                        sceneId: canvas.scene.id,
                        tokenId: t.id,
                        actorId: t.actor.id,
                        actorLink: isLinked,
                        name: t.name,
                        fire: 0
                    });
                    added++;
                }
            }
            if (added > 0) {
                await syncAndRender();
            } else {
                ui.notifications.info("Selected/targeted tokens are already in the list.");
            }
        };

        const bindRowListeners = () => {
            // Thumbnail click -> Select token (Shift-click toggles multi-select like on canvas)
            listEl.querySelectorAll(".sc-select-token").forEach(btn => {
                btn.addEventListener("click", (ev) => {
                    const idx = Number(ev.currentTarget.dataset.index);
                    const entry = state.entries[idx];
                    const token = findActiveSceneToken(entry);

                    if (!token) {
                        return ui.notifications.warn(`"${entry.name}" does not have an active token on this scene.`);
                    }

                    if (canvas.tokens && !canvas.tokens.active) {
                        canvas.tokens.activate();
                    }

                    if (ev.shiftKey) {
                        if (token.controlled) {
                            token.release();
                        } else {
                            token.control({ releaseOthers: false });
                        }
                    } else {
                        token.control({ releaseOthers: true });
                        canvas.animatePan({ x: token.center.x, y: token.center.y, duration: 250 });
                    }

                    syncSelectionHighlights();
                });
            });

            listEl.querySelectorAll(".sc-fire-input").forEach(input => {
                input.addEventListener("change", async (ev) => {
                    const idx = Number(ev.currentTarget.dataset.index);
                    state.entries[idx].fire = Math.max(0, Number(ev.currentTarget.value) || 0);
                    ev.currentTarget.value = state.entries[idx].fire;
                    await saveCombatData(state);
                });
            });

            listEl.querySelectorAll(".sc-fire-mod").forEach(btn => {
                btn.addEventListener("click", async (ev) => {
                    const idx = Number(ev.currentTarget.dataset.index);
                    const op = ev.currentTarget.dataset.op;
                    const updated = applyFireOp(state.entries[idx].fire, op);

                    state.entries[idx].fire = updated;
                    const input = listEl.querySelector(`.sc-fire-input[data-index="${idx}"]`);
                    if (input) input.value = updated;
                    await saveCombatData(state);
                });
            });

            listEl.querySelectorAll(".sc-remove-btn").forEach(btn => {
                btn.addEventListener("click", async (ev) => {
                    const idx = Number(ev.currentTarget.dataset.index);
                    state.entries.splice(idx, 1);
                    await syncAndRender();
                });
            });
        };

        // Top toolbar listeners
        html.querySelector(".sc-add-selected")?.addEventListener("click", () => {
            addSceneTokens(canvas.tokens?.controlled ?? []);
        });

        html.querySelector(".sc-add-targeted")?.addEventListener("click", () => {
            addSceneTokens(Array.from(game.user.targets ?? []));
        });

        html.querySelector(".sc-post-chat")?.addEventListener("click", async () => {
            if (!state.entries.length) {
                return ui.notifications.info("No ships in tracker to post.");
            }
            await ChatMessage.create({
                speaker: { alias: "Ship Combat" },
                content: buildChatCardHTML(state.entries)
            });
        });

        html.querySelector(".sc-clear-all")?.addEventListener("click", async () => {
            if (!state.entries.length) return;

            if (CONFIRM_CLEAR) {
                const confirmed = await DialogV2.confirm({
                    window: { title: "Clear Ship Combat?" },
                    content: "<p>Remove all ships and reset saved Fire values?</p>",
                    yes: { label: "Clear All", icon: "fa-solid fa-broom" },
                    no: { label: "Cancel", default: true }
                });
                if (!confirmed) return;
            }

            state.entries = [];
            await syncAndRender();
        });

        // Bottom bulk selection & fire math listeners
        html.querySelector(".sc-select-all")?.addEventListener("click", () => {
            if (!canvas?.tokens) return ui.notifications.warn("No active scene found.");
            if (!canvas.tokens.active) canvas.tokens.activate();

            canvas.tokens.releaseAll();
            let selectedCount = 0;
            for (const entry of state.entries) {
                const token = findActiveSceneToken(entry);
                if (token) {
                    token.control({ releaseOthers: false });
                    selectedCount++;
                }
            }
            if (!selectedCount) {
                ui.notifications.info("None of the tracked ships have tokens on the current scene.");
            }
            syncSelectionHighlights();
        });

        html.querySelector(".sc-deselect-all")?.addEventListener("click", () => {
            canvas?.tokens?.releaseAll();
            syncSelectionHighlights();
        });

        html.querySelectorAll(".sc-bulk-fire-mod").forEach(btn => {
            btn.addEventListener("click", async (ev) => {
                const op = ev.currentTarget.dataset.op;
                let modifiedCount = 0;

                state.entries.forEach((entry, idx) => {
                    const token = findActiveSceneToken(entry);
                    if (token?.controlled) {
                        const updated = applyFireOp(entry.fire, op);
                        entry.fire = updated;
                        const input = listEl.querySelector(`.sc-fire-input[data-index="${idx}"]`);
                        if (input) input.value = updated;
                        modifiedCount++;
                    }
                });

                if (modifiedCount > 0) {
                    await saveCombatData(state);
                } else {
                    ui.notifications.info("No tracked ships are currently selected on the scene.");
                }
            });
        });

        if (updateHookId) Hooks.off("updateActor", updateHookId);
        updateHookId = Hooks.on("updateActor", (actor) => {
            const isTracked = state.entries.some(e => {
                const resolved = resolveEntryDocuments(e);
                return resolved.actor?.id === actor.id;
            });
            if (isTracked) refreshUI();
        });

        if (sceneHookId) Hooks.off("canvasReady", sceneHookId);
        sceneHookId = Hooks.on("canvasReady", () => refreshUI());

        if (controlHookId) Hooks.off("controlToken", controlHookId);
        controlHookId = Hooks.on("controlToken", () => syncSelectionHighlights());

        bindRowListeners();
    }, { once: true });

    dialog.addEventListener("close", () => {
        if (updateHookId) Hooks.off("updateActor", updateHookId);
        if (sceneHookId) Hooks.off("canvasReady", sceneHookId);
        if (controlHookId) Hooks.off("controlToken", controlHookId);
    }, { once: true });

    dialog.render({ force: true });
}

openShipCombatDialog();