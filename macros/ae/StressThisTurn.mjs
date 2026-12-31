/**
 * Single-Actor Live Stress Tracker – Foundry VTT v14 macro (Daggerheart)
 *
 *  - Configure ACTOR_ID (or ACTOR_NAME as fallback) at the top of the macro.
 *  - Updates live: registers an updateActor hook on open and removes it on close.
 *  - Displays the actor's thumbnail and name, current Stress (fraction + bar),
 *    and the Stress delta since "mark!" was last pressed.
 *  - Stores the baseline Stress value in actor flag: world.StressTakenThisTurn.
 *  - Includes a button to post the current Stress & Delta summary to chat.
 *  - Running the macro again while the dialog is open brings it to the front.
 *
 * img: 'icons/magic/lightning/bolt-strike-purple.webp'
 */

const ACTOR_ID = "0yeNPI0SiIJBKxmJ"; // Target Actor ID (preferred)
const ACTOR_NAME = "";               // Optional fallback if ACTOR_ID is blank

(async () => {
    const { DialogV2 } = foundry.applications.api;

    const resolveActor = () => {
        if (ACTOR_ID) {
            const byId = game.actors.get(ACTOR_ID);
            if (byId) return byId;
        }
        if (ACTOR_NAME) {
            return game.actors.getName(ACTOR_NAME) ?? null;
        }
        return null;
    };

    const targetActor = resolveActor();
    if (!targetActor) {
        ui.notifications.warn(`Stress Tracker: Actor not found (${ACTOR_ID || ACTOR_NAME || "unconfigured"}).`);
        return;
    }

    const DIALOG_ID = `dh-stress-tracker-${targetActor.id}`;
    const existing = foundry.applications.instances.get(DIALOG_ID);
    if (existing) {
        existing.bringToFront();
        return;
    }

    const esc = (s) => foundry.utils.escapeHTML(String(s ?? ""));
    let lastHtml = "";

    const getStress = (actor) => {
        const s = actor.system ?? {};
        for (const k of ["resources.stress", "stress"]) {
            const valObj = foundry.utils.getProperty(s, k);
            if (valObj && typeof valObj === "object" && "value" in valObj) {
                const val = Number(valObj.value) || 0;
                const max = Number(valObj.max) || 0;
                const pct = max > 0 ? Math.min(100, Math.max(0, Math.round((val / max) * 100))) : 0;
                return { val, max, text: max > 0 ? `${val}/${max}` : `${val}`, pct };
            }
            if (typeof valObj === "number") {
                return { val: valObj, max: 0, text: `${valObj}`, pct: 0 };
            }
        }
        return { val: 0, max: 0, text: "—", pct: 0 };
    };

    const getDeltaInfo = (actor, stress) => {
        const markedBase = actor.getFlag("world", "StressTakenThisTurn");
        const hasMark = typeof markedBase === "number" && !Number.isNaN(markedBase);
        const delta = hasMark ? stress.val - markedBase : 0;

        const text = !hasMark
            ? "—"
            : delta > 0
                ? `+${delta}`
                : `${delta}`;

        const color = !hasMark || delta === 0
            ? "rgba(255,255,255,0.65)"
            : delta > 0
                ? "#e74c3c"
                : "#2ecc71";

        const chatColor = !hasMark || delta === 0
            ? "inherit"
            : delta > 0
                ? "#c0392b"
                : "#27ae60";

        return { markedBase, hasMark, delta, text, color, chatColor };
    };

    const renderBody = (actor) => {
        const stress = getStress(actor);
        const deltaInfo = getDeltaInfo(actor, stress);

        const deltaTitle = deltaInfo.hasMark
            ? `Stress change since last mark! (baseline: ${deltaInfo.markedBase})`
            : `Not marked yet — press "mark!" to set the current Stress (${stress.val}) as baseline`;

        return `
        <div style="display:flex;align-items:center;gap:10px;padding:4px 2px 8px;">
          <img src="${esc(actor.img || "icons/svg/mystery-man.svg")}" alt="${esc(actor.name)}" width="42" height="42"
               style="width:42px;height:42px;object-fit:cover;border-radius:5px;border:1px solid rgba(255,255,255,0.3);flex-shrink:0;" />
          <div style="min-width:155px;flex:1;">
            <div style="font-weight:bold;font-size:1em;margin-bottom:5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;" title="${esc(actor.name)}">
              ${esc(actor.name)}
            </div>
            <div style="display:flex;align-items:center;gap:8px;">
              <div style="flex:1;min-width:95px;" title="Current Stress">
                <div style="font-size:0.72em;opacity:0.7;margin-bottom:2px;text-transform:uppercase;letter-spacing:0.04em;">
                  <i class="fa-solid fa-bolt" style="color:#9b59b6;"></i> Stress
                </div>
                <div style="position:relative;background:rgba(255,255,255,0.08);border:1px solid rgba(255,255,255,0.16);border-radius:3px;height:22px;line-height:20px;text-align:center;overflow:hidden;font-weight:bold;color:#fff;text-shadow:0 1px 2px #000;">
                  <div style="position:absolute;inset:0 auto 0 0;width:${stress.pct}%;background:#8e44ad;opacity:0.72;"></div>
                  <span style="position:relative;z-index:1;">${stress.text}</span>
                </div>
              </div>
              <div style="width:62px;flex-shrink:0;" title="${esc(deltaTitle)}">
                <div style="font-size:0.72em;opacity:0.7;margin-bottom:2px;text-align:center;text-transform:uppercase;letter-spacing:0.04em;">
                  Delta
                </div>
                <div style="background:rgba(255,255,255,0.08);border:1px solid rgba(255,255,255,0.16);border-radius:3px;height:22px;line-height:20px;text-align:center;font-weight:bold;color:${deltaInfo.color};">
                  ${deltaInfo.text}
                </div>
              </div>
            </div>
          </div>
        </div>
        <div style="display:flex;gap:6px;padding-top:2px;">
          <button type="button" id="dh-mark-stress" style="flex:1;height:26px;min-height:26px;line-height:1;font-size:0.88em;font-weight:bold;cursor:pointer;">
            <i class="fa-solid fa-bookmark"></i> mark!
          </button>
          <button type="button" id="dh-post-stress" style="flex:1;height:26px;min-height:26px;line-height:1;font-size:0.88em;font-weight:bold;cursor:pointer;" title="Post current Stress & Delta to chat">
            <i class="fa-solid fa-comment"></i> Post
          </button>
        </div>`;
    };

    const postToChat = async (actor) => {
        const stress = getStress(actor);
        const deltaInfo = getDeltaInfo(actor, stress);

        const deltaLine = deltaInfo.hasMark
            ? `<div><strong>Delta:</strong> <span style="color:${deltaInfo.chatColor};font-weight:bold;">${deltaInfo.text}</span> <span style="opacity:0.75;font-size:0.9em;">(since ${deltaInfo.markedBase})</span></div>`
            : `<div><strong>Delta:</strong> <span style="opacity:0.75;">— (not marked yet)</span></div>`;

        const content = `
        <div style="display:flex;align-items:center;gap:8px;">
          <img src="${esc(actor.img || "icons/svg/mystery-man.svg")}" alt="${esc(actor.name)}" width="36" height="36"
               style="width:36px;height:36px;object-fit:cover;border-radius:4px;border:1px solid rgba(0,0,0,0.25);flex-shrink:0;" />
          <div style="line-height:1.35;">
            <div><i class="fa-solid fa-bolt" style="color:#8e44ad;"></i> <strong>Stress:</strong> ${stress.text}</div>
            ${deltaLine}
          </div>
        </div>`;

        await ChatMessage.create({
            speaker: ChatMessage.getSpeaker({ actor }),
            content
        });
    };

    lastHtml = renderBody(targetActor);

    const dialog = new DialogV2({
        id: DIALOG_ID,
        window: { title: `${targetActor.name} – Stress`, icon: "fa-solid fa-bolt" },
        position: { width: "auto" },
        content: `<div id="dh-stress-wrap">${lastHtml}</div>`,
        buttons: [{ action: "close", label: "Close", icon: "fa-solid fa-xmark", default: true }]
    });

    const bindButtons = () => {
        dialog.element?.querySelector("#dh-mark-stress")?.addEventListener("click", async () => {
            const actor = game.actors.get(targetActor.id);
            if (!actor) return;
            const currentVal = getStress(actor).val;
            await actor.setFlag("world", "StressTakenThisTurn", currentVal);
            refresh(true);
        });

        dialog.element?.querySelector("#dh-post-stress")?.addEventListener("click", async () => {
            const actor = game.actors.get(targetActor.id);
            if (!actor) return;
            await postToChat(actor);
        });
    };

    const refresh = (force = false) => {
        const actor = game.actors.get(targetActor.id);
        const wrap = dialog.element?.querySelector("#dh-stress-wrap");
        if (!actor || !wrap) return;

        const html = renderBody(actor);
        if (!force && html === lastHtml) return;

        lastHtml = html;
        wrap.innerHTML = html;
        bindButtons();
        dialog.setPosition({ width: "auto", height: "auto" });
    };

    // Live updates whenever this specific actor's Stress or flags change
    const updateHookId = Hooks.on("updateActor", (actor) => {
        if (actor.id === targetActor.id) refresh();
    });

    const deleteHookId = Hooks.on("deleteActor", (actor) => {
        if (actor.id === targetActor.id) dialog.close();
    });

    dialog.addEventListener("close", () => {
        Hooks.off("updateActor", updateHookId);
        Hooks.off("deleteActor", deleteHookId);
    });

    dialog.addEventListener("render", () => {
        bindButtons();
    });

    await dialog.render({ force: true });
})();
