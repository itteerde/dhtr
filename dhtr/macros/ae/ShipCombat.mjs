/**
 * Daggerheart Ship Combat Tracker (DialogV2) - v23
 * GM-Only | Foundry VTT v14
 */

// ==========================================
// CONFIGURATION
// ==========================================
const CONFIRM_CLEAR = true;  // Set to false to disable the confirmation popout on Clear
const ENABLE_FIRE_BG = true; // Tech-demo: animated fire & embers background behind dialog

/**
 * Computes the explosion target number from a vessel's Max HP.
 * Total (1d6 + Fire) >= returned threshold triggers an explosion.
 */
function getExplosionThreshold(maxHP) {
    const hp = Number(maxHP) || 0;
    if (hp > 25) return 22;
    if (hp > 20) return 20;
    if (hp > 15) return 18;
    if (hp > 12) return 16;
    if (hp > 9) return 14;
    return 12;
}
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

// Resolve TokenDocument & Actor for display/stats (works across scenes and for unlinked tokens)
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

function getActorHP(actor) {
    const sys = actor?.system ?? {};
    const hpObj =
        sys.resources?.hitPoints ??
        sys.hp ??
        sys.resources?.hp ??
        sys.tracks?.hp ??
        { value: 0, max: 6 };

    const value = Number(hpObj.value ?? 0);
    const max = Number(hpObj.max ?? 6) || 1;
    return { value, max };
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

function getEntryDisposition(entry, activeToken, tokenDoc, actor) {
    const raw =
        activeToken?.document?.disposition ??
        tokenDoc?.disposition ??
        actor?.prototypeToken?.disposition ??
        entry.disposition ??
        CONST.TOKEN_DISPOSITIONS.NEUTRAL;
    return Number(raw);
}

function applyFireOp(current, op) {
    const val = Number(current) || 0;
    if (op === "half") return Math.floor(val / 2);
    if (op === "dec") return Math.max(0, val - 1);
    if (op === "inc") return val + 1;
    if (op === "double") return val * 2;
    return val;
}

// Procedural Fire & Ember Canvas Background (Tech-Demo)
function attachFireBackground(dialogEl) {
    const host = dialogEl.querySelector(".window-content") ?? dialogEl;
    if (getComputedStyle(host).position === "static") {
        host.style.position = "relative";
    }

    const canvasEl = document.createElement("canvas");
    canvasEl.className = "sc-fire-bg-canvas";
    canvasEl.style.cssText =
        "position:absolute; inset:0; width:100%; height:100%; pointer-events:none; z-index:0; opacity:0.55; border-radius:inherit;";

    // Ensure foreground content stays above the canvas
    Array.from(host.children).forEach(child => {
        if (getComputedStyle(child).position === "static") {
            child.style.position = "relative";
        }
        child.style.zIndex = "1";
    });

    host.prepend(canvasEl);

    const ctx = canvasEl.getContext("2d");
    let animFrameId = null;
    let particles = [];

    const resize = () => {
        const rect = host.getBoundingClientRect();
        canvasEl.width = Math.max(1, Math.floor(rect.width));
        canvasEl.height = Math.max(1, Math.floor(rect.height));
    };
    resize();

    const spawnParticle = (w, h, startRandomY = false) => {
        const isEmber = Math.random() < 0.35;
        return {
            x: Math.random() * w,
            y: startRandomY ? Math.random() * h : h + Math.random() * 20,
            vx: (Math.random() - 0.5) * (isEmber ? 0.9 : 0.4),
            vy: -(isEmber ? 1.2 + Math.random() * 1.8 : 0.7 + Math.random() * 1.2),
            size: isEmber ? 1.5 + Math.random() * 2.5 : 14 + Math.random() * 26,
            life: 0,
            maxLife: isEmber ? 90 + Math.random() * 90 : 70 + Math.random() * 70,
            wobble: Math.random() * Math.PI * 2,
            isEmber
        };
    };

    for (let i = 0; i < 65; i++) {
        particles.push(spawnParticle(canvasEl.width, canvasEl.height, true));
    }

    const renderLoop = () => {
        const w = canvasEl.width;
        const h = canvasEl.height;
        ctx.clearRect(0, 0, w, h);

        // Warm basal fire glow along bottom of dialog
        const baseGrad = ctx.createLinearGradient(0, h, 0, h * 0.25);
        baseGrad.addColorStop(0, "rgba(230, 80, 15, 0.42)");
        baseGrad.addColorStop(0.5, "rgba(180, 35, 10, 0.16)");
        baseGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = baseGrad;
        ctx.fillRect(0, 0, w, h);

        ctx.globalCompositeOperation = "lighter";

        for (let i = 0; i < particles.length; i++) {
            const p = particles[i];
            p.life++;
            p.wobble += 0.06;
            p.x += p.vx + Math.sin(p.wobble) * (p.isEmber ? 0.5 : 0.35);
            p.y += p.vy;

            const progress = p.life / p.maxLife;
            const alpha = Math.sin(progress * Math.PI);

            if (p.isEmber) {
                ctx.beginPath();
                ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
                ctx.fillStyle = `rgba(255, ${Math.floor(170 - progress * 90)}, 40, ${alpha * 0.9})`;
                ctx.fill();
            } else {
                const radius = p.size * (1 - progress * 0.45);
                const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, radius);
                grad.addColorStop(0, `rgba(255, 200, 70, ${alpha * 0.28})`);
                grad.addColorStop(0.5, `rgba(235, 85, 20, ${alpha * 0.18})`);
                grad.addColorStop(1, "rgba(180, 20, 0, 0)");
                ctx.fillStyle = grad;
                ctx.beginPath();
                ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
                ctx.fill();
            }

            if (p.life >= p.maxLife || p.y < -30) {
                particles[i] = spawnParticle(w, h, false);
            }
        }

        ctx.globalCompositeOperation = "source-over";
        animFrameId = requestAnimationFrame(renderLoop);
    };

    const resizeObserver = new ResizeObserver(() => resize());
    resizeObserver.observe(host);
    animFrameId = requestAnimationFrame(renderLoop);

    return () => {
        if (animFrameId) cancelAnimationFrame(animFrameId);
        resizeObserver.disconnect();
        canvasEl.remove();
    };
}

const MATH_BTN_STYLE =
    "flex:0 0 26px; height:26px; padding:0; display:inline-flex; align-items:center; justify-content:center; font-size:12px; font-weight:bold;";

function buildRowsHTML(entries) {
    if (!entries.length) {
        return `
            <div class="sc-empty" style="text-align:center; padding: 20px; opacity: 0.7;">
                No ships in tracker. Select or target tokens on the scene and click Add above.
            </div>
        `;
    }

    const D = CONST.TOKEN_DISPOSITIONS;
    const buckets = {
        [D.HOSTILE]: [],
        [D.FRIENDLY]: [],
        [D.NEUTRAL]: [],
        [D.SECRET]: []
    };

    entries.forEach((entry, idx) => {
        const { tokenDoc, actor } = resolveEntryDocuments(entry);
        const activeToken = findActiveSceneToken(entry);
        const name = activeToken?.name ?? tokenDoc?.name ?? actor?.name ?? entry.name ?? "Unknown";
        const disp = getEntryDisposition(entry, activeToken, tokenDoc, actor);
        const targetBucket = buckets[disp] ? disp : D.NEUTRAL;

        buckets[targetBucket].push({ entry, idx, tokenDoc, actor, activeToken, name });
    });

    const sections = [
        { key: D.HOSTILE, label: "Hostile", color: "#e74c3c" },
        { key: D.FRIENDLY, label: "Friendly", color: "#2ecc71" },
        { key: D.NEUTRAL, label: "Neutral", color: "#f1c40f" },
        { key: D.SECRET, label: "Secret", color: "#9b59b6" }
    ];

    return sections
        .filter(sec => buckets[sec.key].length > 0)
        .map(sec => {
            const headerHTML = `
                <div class="sc-group-header" style="padding:4px 8px; font-size:11px; font-weight:bold; text-transform:uppercase; letter-spacing:0.6px; color:${sec.color}; background:rgba(0,0,0,0.35); border-top:1px solid rgba(255,255,255,0.12); border-bottom:1px solid rgba(255,255,255,0.12);">
                    ${sec.label}
                </div>
            `;

            const rowsHTML = buckets[sec.key]
                .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true }))
                .map(({ entry, idx, tokenDoc, actor, activeToken, name }) => {
                    const isControlled = Boolean(activeToken?.controlled);
                    const targetActor = activeToken?.actor ?? actor;
                    const img =
                        activeToken?.document?.texture?.src ??
                        tokenDoc?.texture?.src ??
                        actor?.img ??
                        "icons/svg/mystery-man.svg";

                    const hp = getActorHP(targetActor);
                    const hpPct = Math.min(100, Math.max(0, Math.round((hp.value / hp.max) * 100)));

                    const { value, max } = getActorStress(targetActor);
                    const pct = Math.min(100, Math.max(0, Math.round((value / max) * 100)));

                    // Stress delta since last mark
                    const markVal = typeof entry.stressMark === "number" ? entry.stressMark : value;
                    const delta = value - markVal;
                    const deltaText = delta > 0 ? `+${delta}` : `${delta}`;
                    const deltaColor = delta > 0 ? "#ff6b6b" : delta < 0 ? "#51cf66" : "inherit";
                    const deltaOpacity = delta === 0 ? "0.65" : "1";

                    const thumbTitle = activeToken
                        ? `${name} — Click to select (Shift-click to toggle multi-select)`
                        : `${name} (Not on current scene)`;

                    const selectionStyle = isControlled
                        ? "border:2px solid #ff6400; box-shadow:0 0 6px rgba(255,100,0,0.8);"
                        : "border:1px solid var(--color-border-light-tertiary);";

                    const explodedOverlay = entry.exploded
                        ? `<div class="sc-exploded-line" title="EXPLODED!" style="position:absolute; left:4px; right:4px; top:50%; height:2px; background:#ff2a2a; box-shadow:0 0 6px rgba(255,42,42,0.95); transform:translateY(-50%); pointer-events:none; z-index:5;"></div>`
                        : "";

                    const rowBg = entry.exploded ? "background:rgba(255, 42, 42, 0.12);" : "";

                    return `
                        <div class="sc-row" data-id="${entry.id ?? idx}" data-index="${idx}" style="position:relative; display:flex; align-items:center; gap:10px; padding:6px; border-bottom:1px solid var(--color-border-light-tertiary); ${rowBg}">
                            ${explodedOverlay}
                            <button type="button" class="sc-select-token" data-index="${idx}" title="${thumbTitle}" style="flex:0 0 38px; width:38px; height:38px; padding:0; border-radius:4px; overflow:hidden; cursor:${activeToken ? "pointer" : "not-allowed"}; opacity:${activeToken ? "1" : "0.55"}; ${selectionStyle}">
                                <img src="${img}" alt="${name}" style="width:100%; height:100%; object-fit:cover; display:block; pointer-events:none;" />
                            </button>

                            <div style="flex:1; min-width:90px; font-weight:bold; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${name}">
                                ${name}
                            </div>

                            <div style="flex:1; display:flex; align-items:center; gap:6px; min-width:85px;" title="Hit Points: ${hp.value} / ${hp.max} (Explosion threshold: ${getExplosionThreshold(hp.max)})">
                                <span style="font-variant-numeric: tabular-nums; white-space:nowrap;">${hp.value} / ${hp.max}</span>
                                <div style="flex:1; height:12px; background:rgba(0,0,0,0.35); border-radius:6px; overflow:hidden; border:1px solid rgba(255,255,255,0.15);">
                                    <div style="width:${hpPct}%; height:100%; background:#c0392b; transition: width 0.2s;"></div>
                                </div>
                            </div>

                            <div style="flex:1; display:flex; align-items:center; gap:6px; min-width:85px;" title="Stress: ${value} / ${max}">
                                <span style="font-variant-numeric: tabular-nums; white-space:nowrap;">${value} / ${max}</span>
                                <div style="flex:1; height:12px; background:rgba(0,0,0,0.35); border-radius:6px; overflow:hidden; border:1px solid rgba(255,255,255,0.15);">
                                    <div style="width:${pct}%; height:100%; background:#9b59b6; transition: width 0.2s;"></div>
                                </div>
                            </div>

                            <div style="display:flex; align-items:center; gap:4px; flex:0 0 64px; justify-content:flex-end;" title="Stress delta since last mark (marked at ${markVal})">
                                <span style="min-width:26px; text-align:right; font-weight:bold; font-variant-numeric:tabular-nums; color:${deltaColor}; opacity:${deltaOpacity};">
                                    ${deltaText}
                                </span>
                                <button type="button" class="sc-mark-stress" data-index="${idx}" title="Mark current Stress (${value}) as new baseline" style="flex:0 0 26px; height:26px; padding:0; display:inline-flex; align-items:center; justify-content:center;">
                                    <i class="fa-solid fa-stopwatch"></i>
                                </button>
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
                })
                .join("");

            return headerHTML + rowsHTML;
        })
        .join("");
}

function buildChatCardHTML(entries) {
    const D = CONST.TOKEN_DISPOSITIONS;

    const buckets = {
        [D.HOSTILE]: [],
        [D.FRIENDLY]: [],
        [D.NEUTRAL]: []
    };

    for (const entry of entries) {
        const { tokenDoc, actor } = resolveEntryDocuments(entry);
        const activeToken = findActiveSceneToken(entry);
        const disp = getEntryDisposition(entry, activeToken, tokenDoc, actor);

        // Exclude Secret disposition from public status card
        if (disp === D.SECRET) continue;

        const name = activeToken?.name ?? tokenDoc?.name ?? actor?.name ?? entry.name ?? "Unknown";
        const targetBucket = buckets[disp] ? disp : D.NEUTRAL;
        buckets[targetBucket].push({ entry, tokenDoc, actor, activeToken, name });
    }

    const sections = [
        { key: D.HOSTILE, label: "Hostile", color: "#e74c3c" },
        { key: D.FRIENDLY, label: "Friendly", color: "#2ecc71" },
        { key: D.NEUTRAL, label: "Neutral", color: "#f1c40f" }
    ];

    const bodyHTML = sections
        .filter(sec => buckets[sec.key].length > 0)
        .map(sec => {
            const sectionHeader = `
                <tr>
                    <th colspan="3" style="padding:4px 6px; text-align:left; font-size:11px; text-transform:uppercase; letter-spacing:0.5px; color:${sec.color}; background:rgba(0,0,0,0.22); border-top:1px solid rgba(128,128,128,0.35); border-bottom:1px solid rgba(128,128,128,0.25);">
                        ${sec.label}
                    </th>
                </tr>
            `;

            const rows = buckets[sec.key]
                .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true }))
                .map(({ entry, tokenDoc, actor, activeToken, name }) => {
                    const img =
                        activeToken?.document?.texture?.src ??
                        tokenDoc?.texture?.src ??
                        actor?.img ??
                        "icons/svg/mystery-man.svg";
                    const { value } = getActorStress(activeToken?.actor ?? actor);

                    const markVal = typeof entry.stressMark === "number" ? entry.stressMark : value;
                    const casualties = value - markVal;
                    const casualtiesText = casualties > 0 ? `+${casualties}` : `${casualties}`;
                    const casualtiesColor = casualties > 0 ? "#e74c3c" : casualties < 0 ? "#27ae60" : "inherit";

                    const fire = Number(entry.fire) || 0;
                    const fireColor = fire > 0 ? "#e74c3c" : "inherit";

                    return `
                        <tr style="border-bottom:1px solid rgba(128,128,128,0.2);">
                            <td style="padding:4px 6px;">
                                <div style="display:flex; align-items:center; gap:6px; font-weight:bold; font-size:12px;">
                                    <img src="${img}" style="width:22px; height:22px; object-fit:cover; border-radius:3px; flex:0 0 22px; border:none;" />
                                    <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${name}">${name}</span>
                                </div>
                            </td>
                            <td style="padding:4px 6px; text-align:center; font-weight:bold; font-variant-numeric:tabular-nums; color:${casualtiesColor};" title="Casualties (Stress delta since last mark)">
                                ${casualtiesText}
                            </td>
                            <td style="padding:4px 6px; text-align:center; font-weight:bold; font-variant-numeric:tabular-nums; color:${fireColor};" title="Fire">
                                ${fire}
                            </td>
                        </tr>
                    `;
                })
                .join("");

            return sectionHeader + rows;
        })
        .join("");

    if (!bodyHTML) {
        return `
            <div class="daggerheart-ship-combat-card" style="font-size:12px;">
                <div style="font-weight:bold; padding-bottom:4px; border-bottom:1px solid rgba(128,128,128,0.4);">
                    <i class="fa-solid fa-anchor"></i> Ship Combat Status
                </div>
                <div style="padding:6px 0; opacity:0.75;">No visible vessels to report.</div>
            </div>
        `;
    }

    return `
        <div class="daggerheart-ship-combat-card" style="font-size:12px;">
            <div style="font-weight:bold; padding-bottom:4px; margin-bottom:2px;">
                <i class="fa-solid fa-anchor"></i> Ship Combat Status
            </div>
            <table style="width:100%; border-collapse:collapse; margin:0; background:transparent;">
                <thead>
                    <tr style="border-bottom:1px solid rgba(128,128,128,0.45); font-size:12px;">
                        <th style="padding:4px 6px; text-align:left;">Vessel</th>
                        <th style="padding:4px 6px; text-align:center; width:48px;" title="Casualties"><i class="fa-solid fa-skull"></i></th>
                        <th style="padding:4px 6px; text-align:center; width:48px;" title="Fire"><i class="fa-solid fa-fire" style="color:#e67e22;"></i></th>
                    </tr>
                </thead>
                <tbody>
                    ${bodyHTML}
                </tbody>
            </table>
        </div>
    `;
}

function buildExplodedChatTableHTML(explodedEntries) {
    const resolvedItems = explodedEntries
        .map(entry => {
            const { tokenDoc, actor } = resolveEntryDocuments(entry);
            const activeToken = findActiveSceneToken(entry);
            const name = activeToken?.name ?? tokenDoc?.name ?? actor?.name ?? entry.name ?? "Unknown";
            const img =
                activeToken?.document?.texture?.src ??
                tokenDoc?.texture?.src ??
                actor?.img ??
                "icons/svg/mystery-man.svg";
            return { name, img };
        })
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true }));

    const tableRows = resolvedItems
        .map(
            ({ name, img }) => `
                <tr style="border-bottom:1px solid rgba(139, 0, 0, 0.35);">
                    <td style="padding:4px 6px; display:flex; align-items:center; gap:6px; font-weight:bold;">
                        <img src="${img}" style="width:22px; height:22px; object-fit:cover; border-radius:3px; border:1px solid #8b0000;" />
                        <span>${name}</span>
                    </td>
                    <td style="padding:4px 6px; text-align:right; font-weight:bold; color:#ff3b3b; text-transform:uppercase; letter-spacing:0.5px;">
                        <i class="fa-solid fa-burst"></i> Exploded
                    </td>
                </tr>
            `
        )
        .join("");

    return `
        <div class="daggerheart-vamp-explosions-card" style="border:1px solid #7a0019; border-radius:5px; overflow:hidden; background:linear-gradient(180deg, rgba(60, 0, 15, 0.92), rgba(20, 4, 8, 0.95)); color:#f3e6e8; font-size:12px;">
            <div style="padding:6px 8px; background:linear-gradient(90deg, #4a0010, #80001c); border-bottom:1px solid #a30024;">
                <div style="font-weight:bold; font-size:13px; letter-spacing:0.6px; color:#ffccd5; text-transform:uppercase;">
                    <i class="fa-solid fa-fangs"></i><i class="fa-solid fa-skull-crossbones"></i> Feast of Splinters &amp; Ash
                </div>
                <div style="font-size:10px; font-style:italic; color:#e0a8b3; margin-top:2px;">
                    "How sweet the scent of burning timber and boiling blood upon the dark tide..."
                </div>
            </div>
            <table style="width:100%; border-collapse:collapse; margin:0; background:transparent;">
                <thead>
                    <tr style="background:rgba(128, 0, 28, 0.35); border-bottom:1px solid rgba(255, 77, 109, 0.3); font-size:11px; color:#ffb3c1;">
                        <th style="padding:4px 6px; text-align:left;">Vessel</th>
                        <th style="padding:4px 6px; text-align:right;">Fate</th>
                    </tr>
                </thead>
                <tbody>
                    ${tableRows}
                </tbody>
            </table>
        </div>
    `;
}

async function openShipCombatDialog() {
    let state = getCombatData();
    let updateActorHookId = null;
    let updateTokenHookId = null;
    let sceneHookId = null;
    let controlHookId = null;
    let cleanupFireBg = null;
    let explosionLogEntries = [];

    const contentHTML = `
        <div id="ship-combat-tracker" style="display:flex; flex-direction:column; gap:8px; flex:1 1 auto; height:100%; min-height:0; overflow:hidden;">
            <div style="flex:0 0 auto; display:flex; gap:6px; justify-content:space-between; padding-bottom:6px; border-bottom:1px solid var(--color-border-light-primary);">
                <div style="display:flex; gap:6px;">
                    <button type="button" class="sc-add-selected"><i class="fa-solid fa-object-group"></i> Add Selected</button>
                    <button type="button" class="sc-add-targeted"><i class="fa-solid fa-crosshairs"></i> Add Targeted</button>
                </div>
                <div style="display:flex; gap:6px;">
                    <button type="button" class="sc-post-chat" title="Post compact ship combat status to chat"><i class="fa-solid fa-comment-dots"></i> Post to Chat</button>
                    <button type="button" class="sc-clear-all" style="color:#e74c3c;"><i class="fa-solid fa-broom"></i> Clear</button>
                </div>
            </div>

            <div class="sc-list" style="flex:1 1 0; min-height:60px; overflow-y:auto;">
                ${buildRowsHTML(state.entries)}
            </div>

            <div class="sc-bulk-bar" style="flex:0 0 auto; display:flex; align-items:center; justify-content:space-between; gap:10px; padding:8px 6px 2px 6px; margin-top:2px; border-top:1px solid var(--color-border-light-primary);">
                <div style="display:flex; align-items:center; gap:6px;">
                    <button type="button" class="sc-select-all" title="Select all tracked ships on current scene"><i class="fa-solid fa-check-double"></i> Select All</button>
                    <button type="button" class="sc-deselect-all" title="Deselect all tokens on scene"><i class="fa-regular fa-square"></i> Deselect All</button>
                </div>

                <div style="display:flex; align-items:center; gap:10px; padding-right:38px;">
                    <div style="display:flex; align-items:center; gap:4px;" title="Mark current Stress as new baseline for all selected ships">
                        <span style="font-size:12px; opacity:0.8;">Selected:</span>
                        <button type="button" class="sc-bulk-mark-stress" style="height:26px; padding:0 8px; display:inline-flex; align-items:center; gap:4px; font-size:12px;">
                            <i class="fa-solid fa-stopwatch"></i> Mark Stress
                        </button>
                    </div>

                    <div style="display:flex; align-items:center; gap:3px;" title="Apply Fire math to all currently selected ships">
                        <button type="button" class="sc-bulk-fire-mod" data-op="half" title="Halve Fire on selected (÷2)" style="${MATH_BTN_STYLE}">÷2</button>
                        <button type="button" class="sc-bulk-fire-mod" data-op="dec" title="Decrease Fire on selected (−1)" style="${MATH_BTN_STYLE}">−1</button>
                        <i class="fa-solid fa-fire" style="color:#e67e22; margin:0 6px;"></i>
                        <button type="button" class="sc-bulk-fire-mod" data-op="inc" title="Increase Fire on selected (+1)" style="${MATH_BTN_STYLE}">+1</button>
                        <button type="button" class="sc-bulk-fire-mod" data-op="double" title="Double Fire on selected (×2)" style="${MATH_BTN_STYLE}">×2</button>
                    </div>
                </div>
            </div>

            <div class="sc-explosions-bar" style="flex:0 0 auto; display:flex; flex-direction:column; gap:6px; padding:6px 6px 2px 6px; border-top:1px solid var(--color-border-light-primary);">
                <div style="display:flex; align-items:center; gap:6px;">
                    <button type="button" class="sc-roll-explosions" style="flex:1; font-weight:bold; color:#ff6b6b;" title="Roll 1d6 + Fire vs explosion threshold for all selected ships">
                        <i class="fa-solid fa-burst"></i> Explosions!
                    </button>
                    <button type="button" class="sc-post-explosions-chat" style="flex:0 0 auto; font-weight:bold; color:#ff8fa3;" title="Post exploded vessels table to chat">
                        <i class="fa-solid fa-skull-crossbones"></i> Post Exploded
                    </button>
                </div>

                <details class="sc-explosion-log-wrap" style="border:1px solid var(--color-border-light-tertiary); border-radius:4px; background:rgba(0,0,0,0.45); padding:4px 8px;">
                    <summary style="display:flex; align-items:center; justify-content:space-between; cursor:pointer; user-select:none; font-family:monospace; font-size:11px; opacity:0.9;">
                        <span class="sc-explosion-log-label"><i class="fa-solid fa-terminal"></i> Explosion Log (0)</span>
                        <button type="button" class="sc-clear-explosion-log" title="Empty Explosion Log" style="flex:0 0 22px; width:22px; height:22px; padding:0; display:inline-flex; align-items:center; justify-content:center; font-size:11px;">
                            <i class="fa-solid fa-trash"></i>
                        </button>
                    </summary>
                    <pre class="sc-explosion-log" style="margin:6px 0 2px 0; padding:6px; max-height:150px; overflow:auto; font-family:monospace; font-size:11px; line-height:1.45; background:rgba(0,0,0,0.55); border-radius:3px; white-space:pre;">No explosion checks rolled yet.</pre>
                </details>
            </div>
        </div>
    `;

    const dialog = new DialogV2({
        window: { title: "Daggerheart — Ship Combat", resizable: true },
        position: { width: 760, height: 560 },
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
        const trackerEl = html.querySelector("#ship-combat-tracker");
        const windowContent = html.querySelector(".window-content");

        // Ensure every wrapper between .window-content and #ship-combat-tracker
        // participates in a constrained flex column (min-height: 0) so .sc-list
        // expands when enlarged AND scrolls when shrunk.
        if (windowContent) {
            windowContent.style.display = "flex";
            windowContent.style.flexDirection = "column";
            windowContent.style.flex = "1 1 auto";
            windowContent.style.minHeight = "0";
            windowContent.style.overflow = "hidden";
        }

        let parent = trackerEl?.parentElement;
        while (parent && parent !== windowContent) {
            parent.style.display = "flex";
            parent.style.flexDirection = "column";
            parent.style.flex = "1 1 auto";
            parent.style.minHeight = "0";
            parent.style.overflow = "hidden";
            parent = parent.parentElement;
        }

        const dialogFooter = html.querySelector(".form-footer, footer");
        if (dialogFooter) {
            dialogFooter.style.flex = "0 0 auto";
        }

        const listEl = html.querySelector(".sc-list");
        const logPreEl = html.querySelector(".sc-explosion-log");
        const logLabelEl = html.querySelector(".sc-explosion-log-label");

        if (ENABLE_FIRE_BG) {
            cleanupFireBg = attachFireBackground(html);
        }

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

        const getEntryCurrentStress = (entry) => {
            const { actor } = resolveEntryDocuments(entry);
            const activeToken = findActiveSceneToken(entry);
            return getActorStress(activeToken?.actor ?? actor).value;
        };

        const renderExplosionLog = () => {
            const rollRecords = explosionLogEntries.filter(item => item.type === "roll");
            if (logLabelEl) {
                logLabelEl.innerHTML = `<i class="fa-solid fa-terminal"></i> Explosion Log (${rollRecords.length})`;
            }
            if (!logPreEl) return;

            if (!explosionLogEntries.length) {
                logPreEl.textContent = "No explosion checks rolled yet.";
                return;
            }

            const namePad = Math.max(...rollRecords.map(r => r.name.length), 8);
            const firePad = Math.max(...rollRecords.map(r => String(r.fire).length), 1);
            const totalPad = Math.max(...rollRecords.map(r => String(r.total).length), 2);
            const thrPad = Math.max(...rollRecords.map(r => String(r.threshold).length), 2);
            const maxHpPad = Math.max(...rollRecords.map(r => String(r.maxHP).length), 2);

            const sampleLineLength = `[00:00:00] ${"".padEnd(namePad)} | 1d6: 0 + Fire: ${"".padStart(firePad)} = ${"".padStart(totalPad)} vs Thr: ${"".padStart(thrPad)} (Max HP: ${"".padStart(maxHpPad)}) -> EXPLODED!`.length;

            const formattedLines = explosionLogEntries.map((item, i) => {
                if (item.type === "separator") {
                    const header = `=== Explosion Check [${item.timestamp}] (${item.count} selected) `;
                    const line = header.padEnd(Math.max(sampleLineLength, header.length + 4), "=");
                    return i === 0 ? line : `\n${line}`;
                }
                const paddedName = item.name.padEnd(namePad, " ");
                const paddedFire = String(item.fire).padStart(firePad, " ");
                const paddedTotal = String(item.total).padStart(totalPad, " ");
                const paddedThr = String(item.threshold).padStart(thrPad, " ");
                const paddedMaxHp = String(item.maxHP).padStart(maxHpPad, " ");
                const outcome = item.exploded ? "EXPLODED!" : "fine";
                return `[${item.timestamp}] ${paddedName} | 1d6: ${item.die} + Fire: ${paddedFire} = ${paddedTotal} vs Thr: ${paddedThr} (Max HP: ${paddedMaxHp}) -> ${outcome}`;
            });

            logPreEl.textContent = formattedLines.join("\n");
            logPreEl.scrollTop = logPreEl.scrollHeight;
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
                    const initialStress = getActorStress(t.actor).value;
                    state.entries.push({
                        id: foundry.utils.randomID(),
                        sceneId: canvas.scene.id,
                        tokenId: t.id,
                        actorId: t.actor.id,
                        actorLink: isLinked,
                        disposition: Number(t.document.disposition ?? CONST.TOKEN_DISPOSITIONS.NEUTRAL),
                        name: t.name,
                        stressMark: initialStress,
                        fire: 0,
                        exploded: false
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

            // Individual Stress Mark / Lap button
            listEl.querySelectorAll(".sc-mark-stress").forEach(btn => {
                btn.addEventListener("click", async (ev) => {
                    const idx = Number(ev.currentTarget.dataset.index);
                    const entry = state.entries[idx];
                    entry.stressMark = getEntryCurrentStress(entry);
                    await syncAndRender();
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

        // Bottom bulk selection, bulk stress mark & fire math listeners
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

        html.querySelector(".sc-bulk-mark-stress")?.addEventListener("click", async () => {
            let markedCount = 0;

            for (const entry of state.entries) {
                const token = findActiveSceneToken(entry);
                if (token?.controlled) {
                    entry.stressMark = getEntryCurrentStress(entry);
                    markedCount++;
                }
            }

            if (markedCount > 0) {
                await syncAndRender();
            } else {
                ui.notifications.info("No tracked ships are currently selected on the scene.");
            }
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

        // Explosions! check for all selected ships
        html.querySelector(".sc-roll-explosions")?.addEventListener("click", async () => {
            const selectedItems = [];
            state.entries.forEach((entry, idx) => {
                const token = findActiveSceneToken(entry);
                if (token?.controlled) {
                    selectedItems.push({ entry, idx, token });
                }
            });

            if (!selectedItems.length) {
                return ui.notifications.info("No tracked ships are currently selected on the scene.");
            }

            const timestamp = new Date().toLocaleTimeString([], {
                hour12: false,
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit"
            });
            explosionLogEntries.push({ type: "separator", timestamp, count: selectedItems.length });

            for (const { entry, token } of selectedItems) {
                const { tokenDoc, actor } = resolveEntryDocuments(entry);
                const targetActor = token?.actor ?? actor;
                const name = token?.name ?? tokenDoc?.name ?? actor?.name ?? entry.name ?? "Unknown";
                const fire = Number(entry.fire) || 0;
                const maxHP = getActorHP(targetActor).max;
                const threshold = getExplosionThreshold(maxHP);

                const roll = await new Roll("1d6").evaluate();
                const die = Number(roll.total) || 0;
                const total = die + fire;
                const exploded = total >= threshold;

                entry.exploded = exploded;
                explosionLogEntries.push({ type: "roll", timestamp, name, die, fire, total, maxHP, threshold, exploded });
            }

            renderExplosionLog();
            await syncAndRender();
        });

        // Post exploded entries to chat with mean vamp header
        html.querySelector(".sc-post-explosions-chat")?.addEventListener("click", async () => {
            const explodedEntries = state.entries.filter(e => Boolean(e.exploded));
            if (!explodedEntries.length) {
                return ui.notifications.info("No ships have exploded yet.");
            }
            await ChatMessage.create({
                speaker: { alias: "Lord of the Crimson Tide" },
                content: buildExplodedChatTableHTML(explodedEntries)
            });
        });

        // Trash button to clear the explosion log without toggling <details>
        html.querySelector(".sc-clear-explosion-log")?.addEventListener("click", (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            explosionLogEntries = [];
            renderExplosionLog();
        });

        // Live updates for both linked actors and unlinked synthetic token actors
        if (updateActorHookId) Hooks.off("updateActor", updateActorHookId);
        updateActorHookId = Hooks.on("updateActor", (actor) => {
            const isTracked = state.entries.some(e => {
                if (actor.isToken && actor.token) {
                    return e.tokenId === actor.token.id;
                }
                const resolved = resolveEntryDocuments(e);
                return resolved.actor?.id === actor.id;
            });
            if (isTracked) refreshUI();
        });

        if (updateTokenHookId) Hooks.off("updateToken", updateTokenHookId);
        updateTokenHookId = Hooks.on("updateToken", (tokenDoc) => {
            const isTracked = state.entries.some(e => e.tokenId === tokenDoc.id);
            if (isTracked) refreshUI();
        });

        if (sceneHookId) Hooks.off("canvasReady", sceneHookId);
        sceneHookId = Hooks.on("canvasReady", () => refreshUI());

        if (controlHookId) Hooks.off("controlToken", controlHookId);
        controlHookId = Hooks.on("controlToken", () => syncSelectionHighlights());

        bindRowListeners();
    }, { once: true });

    dialog.addEventListener("close", () => {
        if (updateActorHookId) Hooks.off("updateActor", updateActorHookId);
        if (updateTokenHookId) Hooks.off("updateToken", updateTokenHookId);
        if (sceneHookId) Hooks.off("canvasReady", sceneHookId);
        if (controlHookId) Hooks.off("controlToken", controlHookId);
        if (cleanupFireBg) cleanupFireBg();
    }, { once: true });

    dialog.render({ force: true });
}

openShipCombatDialog();