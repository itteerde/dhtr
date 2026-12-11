/**
 * ============================================================================
 * DAGGERHEART PARTY OVERVIEW — FOUNDRY VTT v14 (Foundryborn System v2.13+)
 * ============================================================================
 * - Read-only telemetry of tracked Actors (HP, Stress, Armor, Hope, Loadouts).
 * - Persists ONLY macro configuration & tracked UUIDs on `game.user` flags.
 * - Drag & Drop Actors from Sidebar or Tokens from Canvas to add.
 * - Drag cards horizontally to reorder when Sort Mode is set to "Manual".
 * ============================================================================
 */

const CONFIG = {
    // User Flag Persistence (Must be an active package scope like "world" or "daggerheart")
    flagScope: "world",
    flagKey: "dhPartyOverviewConfig",

    // ApplicationV2 Window Settings
    appId: "dh-party-overview-app",
    windowTitle: "Daggerheart — Party Overview",
    defaultWidth: 900,
    defaultHeight: "auto",

    // Default User Flag State (overridden once saved to game.user)
    defaults: {
        actorUuids: [],       // Array of Actor UUIDs in manual order
        sortMode: "manual",   // "manual" | "alpha"
        onlineOnly: false,    // Filter to actors with at least one active non-GM owner
    },

    // Debug Mode: Adds a "</>" button to each PC card that dumps Actor & Item schema to Console
    debugMode: true,

    // Daggerheart Rules & Item Type Config
    baseMaxHope: 6,
    loadoutItemTypes: ["domainCard", "feature"],
    // Set to true if you also want Ancestry / Community / Subclass cards listed in the loadout pills
    includeHeritageCards: false,
};

/* -------------------------------------------------------------------------- */
/*  Helper Utilities                                                          */
/* -------------------------------------------------------------------------- */

function escapeHTML(str) {
    return foundry.utils.escapeHTML(String(str ?? ""));
}

/**
 * Evaluates simple numeric/formula max values (e.g., "1", "@system.traits.strength.value")
 */
function resolveFormulaNumber(raw, rollData) {
    if (raw === null || raw === undefined || raw === "") return null;
    if (typeof raw === "number") return raw;
    const str = String(raw).trim();
    if (!isNaN(Number(str))) return Number(str);
    try {
        const replaced = Roll.replaceFormulaData(str, rollData, { missing: "0" });
        const evaluated = Function(`"use strict"; return (${replaced});`)();
        return Number.isFinite(evaluated) ? Number(evaluated) : null;
    } catch {
        return null;
    }
}

const SUBCLASS_TIER_ORDER = {
    foundation: 1,
    specialization: 2,
    mastery: 3,
};

/**
 * Returns true if an item/feature is currently active/unlocked on the Actor.
 */
function isItemUnlocked(item, actor) {
    if (item.system?.disabled === true) return false;

    // Exclude vaulted domain cards
    if (item.type === "domainCard" && item.system?.inVault === true) return false;

    // Gate subclass features by the granting subclass's `featureState` (1=foundation, 2=specialization, 3=mastery)
    const granter = item.system?.granter;
    if (item.type === "feature" && granter?.type === "subclass" && granter?.id) {
        const subclassItem = actor.items.get(granter.id);
        if (subclassItem) {
            const unlockedState = Number(subclassItem.system?.featureState ?? 1);
            const requiredTier = SUBCLASS_TIER_ORDER[String(granter.identifier ?? "").toLowerCase()] ?? 1;
            if (requiredTier > unlockedState) return false;
        }
    }

    return true;
}

/**
 * Extracts normalized resource & loadout telemetry from a Foundryborn Daggerheart Actor.
 */
function extractActorTelemetry(actor) {
    const sys = actor.system;
    const rollData = typeof actor.getRollData === "function" ? actor.getRollData() : sys;

    // 1. HP & Stress (value = marked/spent, max = derived total slots)
    const hpSrc = rollData.resources?.hitPoints ?? sys.resources?.hitPoints ?? {};
    const hp = {
        value: Number(hpSrc.value ?? 0),
        max: Number(hpSrc.max ?? 0),
    };

    const stressSrc = rollData.resources?.stress ?? sys.resources?.stress ?? {};
    const stress = {
        value: Number(stressSrc.value ?? 0),
        max: Number(stressSrc.max ?? 0),
    };

    // 2. Hope (system leaves hope.max as null; max is 6 minus Scars)
    const scars = Number(rollData.scars ?? sys.scars ?? 0);
    const hopeSrc = rollData.resources?.hope ?? sys.resources?.hope ?? {};
    const derivedMaxHope = hopeSrc.max ?? Math.max(0, CONFIG.baseMaxHope - scars);
    const hope = {
        value: Number(hopeSrc.value ?? 0),
        max: Number(derivedMaxHope),
    };

    // 3. Armor (Read directly from rollData.armorScore)
    const equippedArmorItems = actor.items.filter((i) => i.type === "armor" && i.system?.equipped);
    const armorNames = equippedArmorItems.map((i) => i.name);
    const armorSrc = rollData.armorScore ?? sys.armorScore ?? null;

    let armor = {
        value: 0,
        max: 0,
        label: armorNames.length ? armorNames.join(", ") : "Unarmored",
    };

    if (armorSrc && typeof armorSrc === "object") {
        armor.value = Number(armorSrc.value ?? 0);
        armor.max = Number(armorSrc.max ?? 0);
    } else {
        for (const item of equippedArmorItems) {
            armor.value += Number(item.system?.armor?.current ?? 0);
            armor.max += Number(item.system?.armor?.max ?? 0);
        }
    }

    // 4. Evasion & Damage Thresholds
    const evasion = rollData.evasion ?? sys.evasion ?? "—";
    const major = rollData.damageThresholds?.major ?? sys.damageThresholds?.major ?? "—";
    const severe = rollData.damageThresholds?.severe ?? sys.damageThresholds?.severe ?? "—";

    // 5. Loadout & Limited-Use Capabilities
    const allowedTypes = [...CONFIG.loadoutItemTypes];
    if (CONFIG.includeHeritageCards) {
        allowedTypes.push("ancestry", "community", "subclass", "class");
    }

    const activeItems = actor.items.filter(
        (i) => allowedTypes.includes(i.type) && isItemUnlocked(i, actor)
    );

    const mappedLoadout = activeItems.map((item) => {
        const usageBadges = [];
        let isDepleted = false;

        // A. Item-level Resource (e.g., Seraph "Prayer Dice" with type: "diceValue")
        const res = item.system?.resource;
        if (res && typeof res === "object") {
            const val = Number(res.value ?? 0);
            const max = resolveFormulaNumber(res.max, rollData);
            const dieTag = res.dieFaces ? ` ${res.dieFaces}` : "";
            if (max !== null && max > 0) {
                usageBadges.push(`${val}/${max}${dieTag}`);
                if (val <= 0) isDepleted = true;
            } else if (val > 0 || res.type === "diceValue") {
                usageBadges.push(`${val}${dieTag}`);
            }
        }

        // B. Action-level Limited Uses (e.g., "Bold Presence", "Boon: Never Say Die", "Leadership at Sea")
        const actions = Object.values(item.system?.actions ?? {});
        for (const act of actions) {
            const maxUses = resolveFormulaNumber(act.uses?.max, rollData);
            if (maxUses !== null && maxUses > 0) {
                const usedOrRemaining = act.uses?.value;
                const recovery = act.uses?.recovery ? `/${act.uses.recovery.replace("Rest", "")}` : "";
                if (usedOrRemaining === null || usedOrRemaining === undefined) {
                    usageBadges.push(`0/${maxUses}${recovery}`);
                } else {
                    usageBadges.push(`${usedOrRemaining}/${maxUses}${recovery}`);
                    if (Number(usedOrRemaining) >= maxUses) isDepleted = true;
                }
            }
        }

        const usageLabel = usageBadges.length ? usageBadges.join(" • ") : null;

        // Determine clean subtitle/tag (Domain for domainCards, Granter type for features)
        let tag = "";
        if (item.type === "domainCard") {
            const dom = item.system?.domain ? item.system.domain[0].toUpperCase() + item.system.domain.slice(1) : "Domain";
            tag = `${dom} L${item.system?.level ?? 1}`;
        } else if (item.type === "feature") {
            const granterType = item.system?.granter?.type;
            const granterId = item.system?.granter?.identifier;
            tag = granterType
                ? `${granterType[0].toUpperCase() + granterType.slice(1)}${granterId ? ` (${granterId})` : ""}`
                : "Feature";
        } else {
            tag = item.type;
        }

        return {
            id: item.id,
            name: item.name,
            type: item.type,
            tag,
            img: item.img,
            recallCost: item.system?.recallCost ?? null,
            usageLabel,
            isDepleted,
            description: item.system?.description || "<em>No description available.</em>",
        };
    });

    // Sort loadout: Domain Cards first, then Features
    mappedLoadout.sort((a, b) => {
        if (a.type !== b.type) return a.type === "domainCard" ? -1 : 1;
        return a.name.localeCompare(b.name);
    });

    // 6. Active Player Ownership Check
    const activePlayerOwners = game.users.filter(
        (u) => !u.isGM && u.active && actor.testUserPermission(u, CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER)
    );

    return {
        actor,
        uuid: actor.uuid,
        name: actor.name,
        img: actor.img,
        hp,
        stress,
        armor,
        hope,
        evasion,
        thresholds: `${major} / ${severe}`,
        loadout: mappedLoadout,
        isPlayerOnline: activePlayerOwners.length > 0,
        ownerNames: activePlayerOwners.map((u) => u.name).join(", "),
    };
}

/* -------------------------------------------------------------------------- */
/*  ApplicationV2 Subclass                                                    */
/* -------------------------------------------------------------------------- */

class DaggerheartPartyOverviewApp extends foundry.applications.api.ApplicationV2 {
    constructor(options = {}) {
        super(options);
        this._hookIds = [];
        this._draggedUuid = null;
        this._injectStyles();
    }

    static DEFAULT_OPTIONS = {
        id: CONFIG.appId,
        classes: ["dh-party-overview"],
        tag: "section",
        window: {
            title: CONFIG.windowTitle,
            icon: "fa-solid fa-shield-halved",
            resizable: true,
        },
        position: {
            width: CONFIG.defaultWidth,
            height: CONFIG.defaultHeight,
        },
        actions: {
            toggleSort: DaggerheartPartyOverviewApp.#onToggleSort,
            toggleOnline: DaggerheartPartyOverviewApp.#onToggleOnline,
            removeActor: DaggerheartPartyOverviewApp.#onRemoveActor,
            openSheet: DaggerheartPartyOverviewApp.#onOpenSheet,
            inspectLoadout: DaggerheartPartyOverviewApp.#onInspectLoadout,
            inspectCard: DaggerheartPartyOverviewApp.#onInspectCard,
            debugDump: DaggerheartPartyOverviewApp.#onDebugDump,
        },
    };

    /* --------------------------- Flag Management ---------------------------- */

    get userConfig() {
        const saved = game.user.getFlag(CONFIG.flagScope, CONFIG.flagKey) ?? {};
        return foundry.utils.mergeObject(foundry.utils.deepClone(CONFIG.defaults), saved);
    }

    async updateUserConfig(patch) {
        const next = foundry.utils.mergeObject(this.userConfig, patch, { inplace: false });
        await game.user.setFlag(CONFIG.flagScope, CONFIG.flagKey, next);
        return next;
    }

    /* --------------------------- Lifecycle & Hooks -------------------------- */

    async _onFirstRender(context, options) {
        await super._onFirstRender(context, options);
        this._registerHooks();
    }

    async _onClose(options) {
        this._unregisterHooks();
        return super._onClose(options);
    }

    _registerHooks() {
        if (this._hookIds.length) return;

        const rerenderIfTracked = (actor) => {
            if (!actor) return;
            if (this.userConfig.actorUuids.includes(actor.uuid)) {
                this.render({ force: false });
            }
        };

        const onActor = Hooks.on("updateActor", (actor) => rerenderIfTracked(actor));
        const onItemUpdate = Hooks.on("updateItem", (item) => rerenderIfTracked(item.parent));
        const onItemCreate = Hooks.on("createItem", (item) => rerenderIfTracked(item.parent));
        const onItemDelete = Hooks.on("deleteItem", (item) => rerenderIfTracked(item.parent));
        const onEffectUpdate = Hooks.on("updateActiveEffect", (effect) => rerenderIfTracked(effect.parent));
        const onEffectCreate = Hooks.on("createActiveEffect", (effect) => rerenderIfTracked(effect.parent));
        const onEffectDelete = Hooks.on("deleteActiveEffect", (effect) => rerenderIfTracked(effect.parent));
        const onUserUpdate = Hooks.on("updateUser", (user, changes) => {
            if (user.id === game.user.id && foundry.utils.hasProperty(changes, `flags.${CONFIG.flagScope}.${CONFIG.flagKey}`)) {
                this.render({ force: false });
            }
            if ("active" in changes) {
                this.render({ force: false });
            }
        });

        this._hookIds = [
            ["updateActor", onActor],
            ["updateItem", onItemUpdate],
            ["createItem", onItemCreate],
            ["deleteItem", onItemDelete],
            ["updateActiveEffect", onEffectUpdate],
            ["createActiveEffect", onEffectCreate],
            ["deleteActiveEffect", onEffectDelete],
            ["updateUser", onUserUpdate],
        ];
    }

    _unregisterHooks() {
        for (const [hookName, id] of this._hookIds) {
            Hooks.off(hookName, id);
        }
        this._hookIds = [];
    }

    /* --------------------------- Data Preparation --------------------------- */

    async _prepareContext(options) {
        const cfg = this.userConfig;
        const resolved = [];

        for (const uuid of cfg.actorUuids) {
            const doc = fromUuidSync(uuid);
            const actor = doc instanceof Actor ? doc : doc?.actor;
            if (actor) {
                resolved.push(extractActorTelemetry(actor));
            }
        }

        const totalCount = resolved.length;
        let visible = cfg.onlineOnly ? resolved.filter((r) => r.isPlayerOnline) : resolved;

        if (cfg.sortMode === "alpha") {
            visible = [...visible].sort((a, b) => a.name.localeCompare(b.name));
        }

        return {
            cfg,
            members: visible,
            totalCount,
            visibleCount: visible.length,
        };
    }

    /* --------------------------- HTML Rendering ----------------------------- */

    async _renderHTML(context, options) {
        const { cfg, members, totalCount, visibleCount } = context;

        const toolbarHTML = `
      <header class="dh-po-toolbar">
        <div class="dh-po-controls">
          <button type="button" class="dh-po-btn" data-action="toggleSort" title="Switch between Manual drag order and Alphabetical order">
            <i class="fa-solid ${cfg.sortMode === "manual" ? "fa-grip-lines" : "fa-arrow-down-a-z"}"></i>
            <span>Sort: <strong>${cfg.sortMode === "manual" ? "Manual" : "A–Z"}</strong></span>
          </button>

          <button type="button" class="dh-po-btn ${cfg.onlineOnly ? "is-active" : ""}" data-action="toggleOnline" title="Show only characters whose player is currently online">
            <i class="fa-solid fa-user-check"></i>
            <span>Online Only</span>
          </button>
        </div>

        <div class="dh-po-meta">
          <span class="dh-po-count" title="Visible / Total Tracked Characters">
            Showing <strong>${visibleCount}</strong> / ${totalCount}
          </span>
          <span class="dh-po-hint">Drop Actors here to track</span>
        </div>
      </header>
    `;

        const cardsHTML = members.length
            ? members.map((m) => this._renderMemberCard(m, cfg.sortMode === "manual")).join("")
            : `<div class="dh-po-empty">
           <i class="fa-solid fa-users-viewfinder"></i>
           <p>${totalCount === 0
                ? "Drag and drop PC Actors from the sidebar (or Tokens from the canvas) into this window."
                : "No tracked characters match the active 'Online Only' filter."}</p>
         </div>`;

        const wrapper = document.createElement("div");
        wrapper.className = "dh-po-container";
        wrapper.innerHTML = `${toolbarHTML}<div class="dh-po-grid">${cardsHTML}</div>`;
        return wrapper;
    }

    _renderMemberCard(m, isDraggable) {
        const renderPips = (current, max, cssClass, tooltipPrefix) => {
            if (!max || max <= 0) return `<span class="dh-po-num">${current}</span>`;
            const filled = Math.min(Math.max(current, 0), max);
            let pips = "";
            for (let i = 0; i < max; i++) {
                pips += `<span class="dh-pip ${cssClass} ${i < filled ? "is-filled" : ""}"></span>`;
            }
            return `<div class="dh-pip-row" title="${escapeHTML(tooltipPrefix)}: ${current} / ${max}">${pips}</div><span class="dh-po-num">${current}/${max}</span>`;
        };

        const loadoutBadges = m.loadout.length
            ? m.loadout
                .map(
                    (item) => `
            <button type="button"
              class="dh-card-pill is-${escapeHTML(item.type)} ${item.isDepleted ? "is-depleted" : ""}"
              data-action="inspectCard"
              data-uuid="${escapeHTML(m.uuid)}"
              data-item-id="${escapeHTML(item.id)}"
              title="${escapeHTML(item.name)} (${escapeHTML(item.tag)})${item.usageLabel ? ` — Uses: ${escapeHTML(item.usageLabel)}` : ""}">
              <span class="dh-card-name">${escapeHTML(item.name)}</span>
              ${item.usageLabel ? `<span class="dh-card-uses">${escapeHTML(item.usageLabel)}</span>` : ""}
            </button>`
                )
                .join("")
            : `<span class="dh-po-muted">No active loadout items</span>`;

        const debugBtn = CONFIG.debugMode
            ? `<button type="button" class="dh-icon-btn" data-action="debugDump" data-uuid="${escapeHTML(m.uuid)}" title="Dump Derived & Raw Schema to Console (F12)">
           <i class="fa-solid fa-code"></i>
         </button>`
            : "";

        return `
      <article class="dh-pc-card" data-uuid="${escapeHTML(m.uuid)}" ${isDraggable ? 'draggable="true"' : ""}>
        <div class="dh-pc-header">
          <img class="dh-pc-avatar" src="${escapeHTML(m.img)}" alt="${escapeHTML(m.name)}" data-action="openSheet" data-uuid="${escapeHTML(m.uuid)}" title="Open Character Sheet" />
          <div class="dh-pc-identity">
            <div class="dh-pc-name-row">
              <span class="dh-status-dot ${m.isPlayerOnline ? "is-online" : "is-offline"}" title="${m.isPlayerOnline ? `Online: ${escapeHTML(m.ownerNames)}` : "Player Offline"}"></span>
              <a class="dh-pc-name" data-action="openSheet" data-uuid="${escapeHTML(m.uuid)}">${escapeHTML(m.name)}</a>
            </div>
            <div class="dh-pc-substats">
              <span title="Evasion"><strong>Eva:</strong> ${escapeHTML(m.evasion)}</span>
              <span title="Damage Thresholds (Major / Severe)"><strong>Thresh:</strong> ${escapeHTML(m.thresholds)}</span>
            </div>
          </div>
          <div class="dh-pc-card-actions">
            ${debugBtn}
            <button type="button" class="dh-icon-btn" data-action="inspectLoadout" data-uuid="${escapeHTML(m.uuid)}" title="Popout Full Capabilities & Loadout">
              <i class="fa-solid fa-layer-group"></i>
            </button>
            <button type="button" class="dh-icon-btn is-danger" data-action="removeActor" data-uuid="${escapeHTML(m.uuid)}" title="Remove from Tracker">
              <i class="fa-solid fa-xmark"></i>
            </button>
          </div>
        </div>

        <div class="dh-pc-resources">
          <div class="dh-res-row">
            <span class="dh-res-label">HP</span>
            ${renderPips(m.hp.value, m.hp.max, "is-hp", "Marked HP")}
          </div>
          <div class="dh-res-row">
            <span class="dh-res-label">Stress</span>
            ${renderPips(m.stress.value, m.stress.max, "is-stress", "Marked Stress")}
          </div>
          <div class="dh-res-row">
            <span class="dh-res-label" title="${escapeHTML(m.armor.label)}">Armor</span>
            ${renderPips(m.armor.value, m.armor.max, "is-armor", `Marked Armor (${m.armor.label})`)}
          </div>
          <div class="dh-res-row">
            <span class="dh-res-label">Hope</span>
            ${renderPips(m.hope.value, m.hope.max, "is-hope", "Current Hope")}
          </div>
        </div>

        <div class="dh-pc-loadout">
          <div class="dh-loadout-header">
            <span>Loadout & Features (${m.loadout.length})</span>
          </div>
          <div class="dh-loadout-list">
            ${loadoutBadges}
          </div>
        </div>
      </article>
    `;
    }

    _replaceHTML(result, content, options) {
        content.replaceChildren(result);
    }

    /* --------------------------- Drag & Drop Setup -------------------------- */

    _onRender(context, options) {
        super._onRender(context, options);

        const DragDropImpl = foundry.applications?.ux?.DragDrop?.implementation ?? DragDrop;
        const dd = new DragDropImpl({
            dropSelector: ".dh-po-container",
            callbacks: {
                drop: this.#onDropExternal.bind(this),
            },
        });
        dd.bind(this.element);

        if (this.userConfig.sortMode === "manual") {
            const cards = this.element.querySelectorAll(".dh-pc-card[draggable='true']");
            cards.forEach((card) => {
                card.addEventListener("dragstart", (ev) => {
                    this._draggedUuid = card.dataset.uuid;
                    card.classList.add("is-dragging");
                    ev.dataTransfer.effectAllowed = "move";
                    ev.dataTransfer.setData("text/plain", JSON.stringify({ type: "DHCardReorder", uuid: this._draggedUuid }));
                });

                card.addEventListener("dragend", () => {
                    this._draggedUuid = null;
                    card.classList.remove("is-dragging");
                    this.element.querySelectorAll(".dh-pc-card").forEach((c) => c.classList.remove("is-drag-over"));
                });

                card.addEventListener("dragover", (ev) => {
                    if (!this._draggedUuid || this._draggedUuid === card.dataset.uuid) return;
                    ev.preventDefault();
                    card.classList.add("is-drag-over");
                });

                card.addEventListener("dragleave", () => {
                    card.classList.remove("is-drag-over");
                });

                card.addEventListener("drop", async (ev) => {
                    if (!this._draggedUuid || this._draggedUuid === card.dataset.uuid) return;
                    ev.preventDefault();
                    ev.stopPropagation();

                    const targetUuid = card.dataset.uuid;
                    const list = [...this.userConfig.actorUuids];
                    const fromIdx = list.indexOf(this._draggedUuid);
                    const toIdx = list.indexOf(targetUuid);

                    if (fromIdx !== -1 && toIdx !== -1) {
                        const [moved] = list.splice(fromIdx, 1);
                        list.splice(toIdx, 0, moved);
                        await this.updateUserConfig({ actorUuids: list });
                    }
                });
            });
        }
    }

    async #onDropExternal(event) {
        let data;
        try {
            data = JSON.parse(event.dataTransfer.getData("text/plain"));
        } catch {
            return;
        }

        if (!data || data.type === "DHCardReorder") return;

        let actor = null;
        if (data.type === "Actor") {
            actor = await fromUuid(data.uuid);
        } else if (data.type === "Token") {
            const tokenDoc = await fromUuid(data.uuid);
            actor = tokenDoc?.actor ?? null;
        }

        if (!actor) {
            ui.notifications.warn("Only Actors or Tokens can be dropped into the Party Overview.");
            return;
        }

        const current = this.userConfig.actorUuids;
        if (current.includes(actor.uuid)) {
            ui.notifications.info(`${actor.name} is already in the Party Overview.`);
            return;
        }

        await this.updateUserConfig({ actorUuids: [...current, actor.uuid] });
    }

    /* --------------------------- UI Action Handlers ------------------------- */

    static async #onToggleSort() {
        const nextMode = this.userConfig.sortMode === "manual" ? "alpha" : "manual";
        await this.updateUserConfig({ sortMode: nextMode });
    }

    static async #onToggleOnline() {
        await this.updateUserConfig({ onlineOnly: !this.userConfig.onlineOnly });
    }

    static async #onRemoveActor(event, target) {
        const uuid = target.dataset.uuid;
        const doc = fromUuidSync(uuid);
        const name = doc?.name ?? "this character";

        const confirmed = await foundry.applications.api.DialogV2.confirm({
            window: { title: "Remove Character from Overview" },
            content: `<p>Remove <strong>${escapeHTML(name)}</strong> from your Party Overview tracker?</p>`,
            yes: { label: "Remove", icon: "fa-solid fa-trash" },
            no: { label: "Cancel", default: true },
        });

        if (!confirmed) return;

        const filtered = this.userConfig.actorUuids.filter((id) => id !== uuid);
        await this.updateUserConfig({ actorUuids: filtered });
    }

    static async #onOpenSheet(event, target) {
        const doc = fromUuidSync(target.dataset.uuid);
        const actor = doc instanceof Actor ? doc : doc?.actor;
        actor?.sheet?.render(true);
    }

    static async #onInspectLoadout(event, target) {
        const doc = fromUuidSync(target.dataset.uuid);
        const actor = doc instanceof Actor ? doc : doc?.actor;
        if (!actor) return;

        const telemetry = extractActorTelemetry(actor);
        const itemsHTML = telemetry.loadout.length
            ? telemetry.loadout
                .map(
                    (item) => `
            <div style="border:1px solid var(--color-border-light-tertiary); border-radius:6px; padding:8px 10px; margin-bottom:8px; background:rgba(0,0,0,0.15);">
              <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:4px;">
                <strong style="font-size:1.05em;">${escapeHTML(item.name)}</strong>
                <span style="font-size:0.85em; opacity:0.85;">
                  ${escapeHTML(item.tag)}${item.recallCost !== null ? ` • Recall: ${item.recallCost}` : ""}${item.usageLabel ? ` • <strong>Uses: ${escapeHTML(item.usageLabel)}</strong>` : ""}
                </span>
              </div>
              <div style="font-size:0.92em; line-height:1.4;">${item.description}</div>
            </div>`
                )
                .join("")
            : `<p>No active loadout items or features found on ${escapeHTML(actor.name)}.</p>`;

        new foundry.applications.api.DialogV2({
            window: {
                title: `${actor.name} — Loadout & Capabilities`,
                icon: "fa-solid fa-layer-group",
                resizable: true,
            },
            position: { width: 540, height: 560 },
            content: `<div style="max-height:480px; overflow-y:auto; padding-right:4px;">${itemsHTML}</div>`,
            buttons: [{ action: "close", label: "Close", default: true }],
        }).render(true);
    }

    static async #onInspectCard(event, target) {
        const doc = fromUuidSync(target.dataset.uuid);
        const actor = doc instanceof Actor ? doc : doc?.actor;
        if (!actor) return;

        const telemetry = extractActorTelemetry(actor);
        const item = telemetry.loadout.find((i) => i.id === target.dataset.itemId);
        if (!item) return;

        new foundry.applications.api.DialogV2({
            window: {
                title: `${actor.name} — ${item.name}`,
                icon: "fa-solid fa-scroll",
                resizable: true,
            },
            position: { width: 440 },
            content: `
        <div style="display:flex; flex-direction:column; gap:8px;">
          <div style="display:flex; justify-content:space-between; font-size:0.9em; opacity:0.85; border-bottom:1px solid var(--color-border-light-tertiary); padding-bottom:4px;">
            <span><strong>${escapeHTML(item.tag)}</strong>${item.recallCost !== null ? ` (Recall Cost: ${item.recallCost})` : ""}</span>
            ${item.usageLabel ? `<span>Uses: <strong>${escapeHTML(item.usageLabel)}</strong></span>` : ""}
          </div>
          <div style="line-height:1.45;">${item.description}</div>
        </div>
      `,
            buttons: [{ action: "close", label: "Close", default: true }],
        }).render(true);
    }

    static async #onDebugDump(event, target) {
        const doc = fromUuidSync(target.dataset.uuid);
        const actor = doc instanceof Actor ? doc : doc?.actor;
        if (!actor) return;

        console.group(`%c[Daggerheart Party Overview Debug] ${actor.name}`, "color: #d4af37; font-weight: bold;");
        console.log("Normalized Telemetry:", extractActorTelemetry(actor));
        console.log("Derived actor.system:", actor.system);
        console.log("actor.getRollData():", actor.getRollData());
        console.log("Items:", actor.items.map((i) => ({ id: i.id, name: i.name, type: i.type, system: i.system })));
        console.groupEnd();

        ui.notifications.info(`Dumped ${actor.name}'s derived & raw schema to DevTools Console (F12).`);
    }

    /* --------------------------- Scoped Styling ----------------------------- */

    _injectStyles() {
        const styleId = `${CONFIG.appId}-styles`;
        if (document.getElementById(styleId)) return;

        const style = document.createElement("style");
        style.id = styleId;
        style.textContent = `
      #${CONFIG.appId} .dh-po-container {
        display: flex;
        flex-direction: column;
        gap: 10px;
        padding: 4px;
      }
      #${CONFIG.appId} .dh-po-toolbar {
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        align-items: center;
        gap: 8px;
        padding: 6px 8px;
        border-radius: 6px;
        background: rgba(0, 0, 0, 0.25);
        border: 1px solid rgba(255, 255, 255, 0.08);
      }
      #${CONFIG.appId} .dh-po-controls {
        display: flex;
        gap: 6px;
      }
      #${CONFIG.appId} .dh-po-btn {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 4px 10px;
        font-size: 0.85rem;
        border-radius: 4px;
        cursor: pointer;
        background: rgba(255, 255, 255, 0.06);
        border: 1px solid rgba(255, 255, 255, 0.15);
        color: inherit;
      }
      #${CONFIG.appId} .dh-po-btn:hover {
        background: rgba(255, 255, 255, 0.14);
      }
      #${CONFIG.appId} .dh-po-btn.is-active {
        background: rgba(212, 175, 55, 0.25);
        border-color: #d4af37;
      }
      #${CONFIG.appId} .dh-po-meta {
        display: flex;
        align-items: center;
        gap: 12px;
        font-size: 0.82rem;
        opacity: 0.85;
      }
      #${CONFIG.appId} .dh-po-hint {
        font-style: italic;
        opacity: 0.7;
      }
      #${CONFIG.appId} .dh-po-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(275px, 1fr));
        gap: 10px;
      }
      #${CONFIG.appId} .dh-po-empty {
        grid-column: 1 / -1;
        text-align: center;
        padding: 28px 16px;
        border: 1px dashed rgba(255, 255, 255, 0.2);
        border-radius: 8px;
        opacity: 0.75;
      }
      #${CONFIG.appId} .dh-po-empty i {
        font-size: 1.8rem;
        margin-bottom: 8px;
      }
      #${CONFIG.appId} .dh-pc-card {
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding: 10px;
        border-radius: 8px;
        background: rgba(20, 20, 26, 0.75);
        border: 1px solid rgba(255, 255, 255, 0.12);
        transition: transform 0.12s ease, border-color 0.12s ease;
      }
      #${CONFIG.appId} .dh-pc-card[draggable="true"] {
        cursor: grab;
      }
      #${CONFIG.appId} .dh-pc-card.is-dragging {
        opacity: 0.45;
      }
      #${CONFIG.appId} .dh-pc-card.is-drag-over {
        border-color: #d4af37;
        box-shadow: 0 0 0 1px #d4af37;
      }
      #${CONFIG.appId} .dh-pc-header {
        display: flex;
        align-items: center;
        gap: 8px;
      }
      #${CONFIG.appId} .dh-pc-avatar {
        width: 40px;
        height: 40px;
        border-radius: 6px;
        object-fit: cover;
        border: 1px solid rgba(255, 255, 255, 0.2);
        cursor: pointer;
        flex-shrink: 0;
      }
      #${CONFIG.appId} .dh-pc-identity {
        flex: 1;
        min-width: 0;
      }
      #${CONFIG.appId} .dh-pc-name-row {
        display: flex;
        align-items: center;
        gap: 6px;
      }
      #${CONFIG.appId} .dh-status-dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        flex-shrink: 0;
      }
      #${CONFIG.appId} .dh-status-dot.is-online {
        background: #3fb950;
        box-shadow: 0 0 6px #3fb950;
      }
      #${CONFIG.appId} .dh-status-dot.is-offline {
        background: #6e7681;
      }
      #${CONFIG.appId} .dh-pc-name {
        font-weight: 700;
        font-size: 0.98rem;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        cursor: pointer;
      }
      #${CONFIG.appId} .dh-pc-name:hover {
        text-decoration: underline;
      }
      #${CONFIG.appId} .dh-pc-substats {
        display: flex;
        gap: 10px;
        font-size: 0.78rem;
        opacity: 0.85;
        margin-top: 2px;
      }
      #${CONFIG.appId} .dh-pc-card-actions {
        display: flex;
        gap: 3px;
        align-self: flex-start;
      }
      #${CONFIG.appId} .dh-icon-btn {
        width: 24px;
        height: 24px;
        padding: 0;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        border-radius: 4px;
        border: 1px solid transparent;
        background: rgba(255, 255, 255, 0.05);
        color: inherit;
        cursor: pointer;
        font-size: 0.78rem;
      }
      #${CONFIG.appId} .dh-icon-btn:hover {
        background: rgba(255, 255, 255, 0.16);
      }
      #${CONFIG.appId} .dh-icon-btn.is-danger:hover {
        background: rgba(218, 54, 51, 0.35);
        color: #ff7b72;
      }
      #${CONFIG.appId} .dh-pc-resources {
        display: flex;
        flex-direction: column;
        gap: 4px;
        padding: 6px 8px;
        border-radius: 6px;
        background: rgba(0, 0, 0, 0.25);
      }
      #${CONFIG.appId} .dh-res-row {
        display: grid;
        grid-template-columns: 46px 1fr auto;
        align-items: center;
        gap: 6px;
        font-size: 0.8rem;
      }
      #${CONFIG.appId} .dh-res-label {
        font-weight: 600;
        opacity: 0.9;
      }
      #${CONFIG.appId} .dh-pip-row {
        display: flex;
        flex-wrap: wrap;
        gap: 3px;
      }
      #${CONFIG.appId} .dh-pip {
        width: 10px;
        height: 10px;
        border-radius: 2px;
        border: 1px solid rgba(255, 255, 255, 0.3);
        background: rgba(255, 255, 255, 0.05);
      }
      #${CONFIG.appId} .dh-pip.is-hp.is-filled {
        background: #da3633;
        border-color: #ff7b72;
      }
      #${CONFIG.appId} .dh-pip.is-stress.is-filled {
        background: #8957e5;
        border-color: #d2a8ff;
      }
      #${CONFIG.appId} .dh-pip.is-armor.is-filled {
        background: #388bfd;
        border-color: #79c0ff;
      }
      #${CONFIG.appId} .dh-pip.is-hope.is-filled {
        background: #d4af37;
        border-color: #f2cc60;
      }
      #${CONFIG.appId} .dh-po-num {
        font-variant-numeric: tabular-nums;
        font-size: 0.78rem;
        opacity: 0.85;
        text-align: right;
      }
      #${CONFIG.appId} .dh-pc-loadout {
        display: flex;
        flex-direction: column;
        gap: 4px;
      }
      #${CONFIG.appId} .dh-loadout-header {
        font-size: 0.75rem;
        text-transform: uppercase;
        letter-spacing: 0.04em;
        opacity: 0.75;
      }
      #${CONFIG.appId} .dh-loadout-list {
        display: flex;
        flex-wrap: wrap;
        gap: 4px;
      }
      #${CONFIG.appId} .dh-card-pill {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 2px 7px;
        border-radius: 4px;
        font-size: 0.76rem;
        background: rgba(255, 255, 255, 0.07);
        border: 1px solid rgba(255, 255, 255, 0.14);
        color: inherit;
        cursor: pointer;
        max-width: 100%;
      }
      #${CONFIG.appId} .dh-card-pill.is-domainCard {
        border-left: 2px solid #d4af37;
      }
      #${CONFIG.appId} .dh-card-pill:hover {
        background: rgba(255, 255, 255, 0.16);
        border-color: rgba(255, 255, 255, 0.3);
      }
      #${CONFIG.appId} .dh-card-pill.is-depleted {
        opacity: 0.48;
        text-decoration: line-through;
      }
      #${CONFIG.appId} .dh-card-name {
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      #${CONFIG.appId} .dh-card-uses {
        padding: 0 4px;
        border-radius: 3px;
        font-weight: 700;
        font-size: 0.72rem;
        background: rgba(212, 175, 55, 0.25);
        color: #f2cc60;
        flex-shrink: 0;
      }
      #${CONFIG.appId} .dh-po-muted {
        font-size: 0.78rem;
        font-style: italic;
        opacity: 0.6;
      }
    `;
        document.head.appendChild(style);
    }
}

/* -------------------------------------------------------------------------- */
/*  Macro Execution Entrypoint                                                */
/* -------------------------------------------------------------------------- */

const existingApp = foundry.applications.instances.get(CONFIG.appId);
if (existingApp) {
    existingApp.render({ force: true });
} else {
    new DaggerheartPartyOverviewApp().render({ force: true });
}