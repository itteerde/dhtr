/**
 * ============================================================================
 * DAGGERHEART PARTY OVERVIEW — FOUNDRY VTT v14 (Foundryborn System v2.13+)
 * ============================================================================
 * - Read-only telemetry of tracked Actors (HP, Stress, Armor, Hope, Loadout, Features, Inventory).
 * - Persists ONLY macro configuration, tracked UUIDs, view mode, and UI collapse state on `game.user` flags.
 * - Drag & Drop World Actors from Sidebar or Tokens from Canvas to add.
 * - Drag cards/rows to reorder when Sort Mode is set to "Manual".
 * ============================================================================
 */

const CONFIG = {
    // User Flag Persistence (Must be an active package scope like "world" or "daggerheart")
    flagScope: "world",
    flagKey: "dhPartyOverviewConfig",

    // ApplicationV2 Window Settings
    appId: "dh-party-overview-app",
    windowTitle: "Daggerheart — Party Overview",
    defaultWidth: 960,
    defaultHeight: "auto",

    // Default User Flag State (overridden once saved to game.user)
    defaults: {
        actorUuids: [],       // Array of Actor UUIDs in manual order
        sortMode: "manual",   // "manual" | "alpha"
        onlineOnly: false,    // Filter to actors with at least one active non-GM owner
        compactMode: false,   // Switch between Full cards (pips + sections) and Compact table (bars)
        collapsed: {          // Persisted collapsible section states
            loadout: false,
            features: false,
            inventory: false,
        },
    },

    // Debug Mode: Adds a "</>" button to each PC card/row that dumps Actor & Item schema to Console
    debugMode: true,

    // Max pips rendered before falling back to a compact progress bar in Full card view
    maxInlinePips: 12,

    // Daggerheart Rules & Item Type Config
    baseMaxHope: 6,
    loadoutItemTypes: ["domainCard", "feature"],
    inventoryItemTypes: ["weapon", "armor", "consumable", "loot"],
    // Set to true if you also want Ancestry / Community / Subclass cards listed under Features
    includeHeritageCards: false,
};

/* -------------------------------------------------------------------------- */
/*  Helper Utilities                                                          */
/* -------------------------------------------------------------------------- */

function escapeHTML(str) {
    return foundry.utils.escapeHTML(String(str ?? ""));
}

function sanitizeHTML(html) {
    return foundry.utils.cleanHTML(String(html ?? ""));
}

/**
 * Evaluates simple numeric/formula max values safely (e.g., "1", "@system.traits.strength.value")
 */
function resolveFormulaNumber(raw, rollData) {
    if (raw === null || raw === undefined || raw === "") return null;
    if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
    const str = String(raw).trim();
    if (!isNaN(Number(str))) return Number(str);
    try {
        const replaced = Roll.replaceFormulaData(str, rollData, { missing: "0" });
        const evaluated = Roll.safeEval(replaced);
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
 * Normalizes a single capability, card, or inventory item for display.
 */
function mapEntryItem(item, rollData) {
    const usageBadges = [];
    let isDepleted = false;

    // A. Quantity badge for stackable inventory items (consumables, loot, etc.)
    const qty = Number(item.system?.quantity ?? 1);
    if (CONFIG.inventoryItemTypes.includes(item.type)) {
        if (qty > 1) usageBadges.push(`×${qty}`);
        if (qty <= 0) isDepleted = true;
    }

    // B. Item-level Resource (e.g., Seraph "Prayer Dice" with type: "diceValue")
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

    // C. Action-level Limited Uses (value = spent uses; null/undefined = 0 spent)
    const actions = Object.values(item.system?.actions ?? {});
    for (const act of actions) {
        const maxUses = resolveFormulaNumber(act.uses?.max, rollData);
        if (maxUses !== null && maxUses > 0) {
            const spent = act.uses?.value ?? 0;
            const recovery = act.uses?.recovery ? `/${act.uses.recovery.replace("Rest", "")}` : "";
            usageBadges.push(`${spent}/${maxUses}${recovery}`);
            if (Number(spent) >= maxUses) isDepleted = true;
        }
    }

    const usageLabel = usageBadges.length ? usageBadges.join(" • ") : null;

    // Subtitle & Category Badge
    let subtitle = "";
    let domainKey = "";
    const isEquipped = Boolean(item.system?.equipped);
    const typeStr = String(item.type ?? "");

    if (typeStr === "domainCard") {
        domainKey = String(item.system?.domain ?? "").toLowerCase();
        const domLabel = domainKey ? domainKey[0].toUpperCase() + domainKey.slice(1) : "Domain";
        const lvl = item.system?.level ?? 1;
        const recall = item.system?.recallCost;
        subtitle = `${domLabel} • L${lvl}${recall !== null && recall !== undefined ? ` • Recall ${recall}` : ""}`;
    } else if (typeStr === "feature") {
        const granterType = item.system?.granter?.type;
        const granterId = item.system?.granter?.identifier;
        subtitle = granterType
            ? `${granterType[0].toUpperCase() + granterType.slice(1)}${granterId ? ` (${granterId})` : ""}`
            : "Feature";
    } else if (typeStr === "weapon") {
        const slot = item.system?.secondary ? "Secondary" : "Primary";
        const range = item.system?.attack?.range ? ` • ${item.system.attack.range}` : "";
        subtitle = `${isEquipped ? "Equipped • " : ""}${slot} Weapon${range}`;
    } else if (typeStr === "armor") {
        const tier = item.system?.tier ? ` • Tier ${item.system.tier}` : "";
        subtitle = `${isEquipped ? "Equipped Armor" : "Armor"}${tier}`;
    } else if (typeStr === "consumable") {
        subtitle = "Consumable";
    } else if (typeStr === "loot") {
        subtitle = "Loot / Gear";
    } else if (typeStr) {
        subtitle = typeStr[0].toUpperCase() + typeStr.slice(1);
    } else {
        subtitle = "Item";
    }

    const rawDesc = item.system?.description;
    const description = rawDesc ? sanitizeHTML(rawDesc) : "<em>No description available.</em>";

    return {
        id: item.id,
        name: item.name,
        type: typeStr,
        isEquipped,
        domainKey,
        subtitle,
        img: item.img || "icons/svg/mystery-man.svg",
        recallCost: item.system?.recallCost ?? null,
        usageLabel,
        isDepleted,
        description,
    };
}

/**
 * Extracts normalized resource, loadout, feature, and inventory telemetry from a Foundryborn Daggerheart Actor.
 */
function extractActorTelemetry(actor) {
    const sys = actor.system;

    // Ensure derived data (such as armorScore) is recomputed after embedded item mark changes
    if (typeof actor.prepareDerivedData === "function") {
        actor.prepareDerivedData();
    }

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

    // 3. Armor (Read fresh derived armorScore from getRollData())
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
            armor.value += Number(item.system?.marks?.value ?? item.system?.armor?.current ?? 0);
            armor.max += Number(item.system?.marks?.max ?? item.system?.armor?.max ?? 0);
        }
    }

    // 4. Evasion & Damage Thresholds
    const evasion = rollData.evasion ?? sys.evasion ?? "—";
    const major = rollData.damageThresholds?.major ?? sys.damageThresholds?.major ?? "—";
    const severe = rollData.damageThresholds?.severe ?? sys.damageThresholds?.severe ?? "—";

    // 5. Separated Loadout (Domain Cards) & Features
    const allowedCapabilityTypes = [...CONFIG.loadoutItemTypes];
    if (CONFIG.includeHeritageCards) {
        allowedCapabilityTypes.push("ancestry", "community", "subclass", "class");
    }

    const activeCapabilities = actor.items.filter(
        (i) => allowedCapabilityTypes.includes(i.type) && isItemUnlocked(i, actor)
    );

    const loadoutCards = activeCapabilities
        .filter((i) => i.type === "domainCard")
        .map((i) => mapEntryItem(i, rollData))
        .sort((a, b) => a.name.localeCompare(b.name));

    const features = activeCapabilities
        .filter((i) => i.type !== "domainCard")
        .map((i) => mapEntryItem(i, rollData))
        .sort((a, b) => a.name.localeCompare(b.name));

    // 6. Inventory (Weapons, Armor, Consumables, Loot) — Equipped first, then alphabetical
    const inventory = actor.items
        .filter((i) => CONFIG.inventoryItemTypes.includes(i.type) && i.system?.disabled !== true)
        .map((i) => mapEntryItem(i, rollData))
        .sort((a, b) => {
            if (a.isEquipped !== b.isEquipped) return a.isEquipped ? -1 : 1;
            return a.name.localeCompare(b.name);
        });

    // 7. Active Player Ownership Check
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
        loadoutCards,
        features,
        inventory,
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
        this._cachedConfig = null;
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
            toggleCompact: DaggerheartPartyOverviewApp.#onToggleCompact,
            toggleSection: DaggerheartPartyOverviewApp.#onToggleSection,
            removeActor: DaggerheartPartyOverviewApp.#onRemoveActor,
            openSheet: DaggerheartPartyOverviewApp.#onOpenSheet,
            inspectLoadout: DaggerheartPartyOverviewApp.#onInspectLoadout,
            inspectCard: DaggerheartPartyOverviewApp.#onInspectCard,
            debugDump: DaggerheartPartyOverviewApp.#onDebugDump,
        },
    };

    /* --------------------------- Flag Management ---------------------------- */

    get userConfig() {
        if (!this._cachedConfig) {
            const saved = game.user.getFlag(CONFIG.flagScope, CONFIG.flagKey) ?? {};
            this._cachedConfig = foundry.utils.mergeObject(foundry.utils.deepClone(CONFIG.defaults), saved);
        }
        return this._cachedConfig;
    }

    async updateUserConfig(patch) {
        const next = foundry.utils.mergeObject(this.userConfig, patch, { inplace: false });
        this._cachedConfig = next;
        await game.user.setFlag(CONFIG.flagScope, CONFIG.flagKey, next);
        return next;
    }

    /* --------------------------- Lifecycle & Hooks -------------------------- */

    async _onFirstRender(context, options) {
        await super._onFirstRender(context, options);
        this._registerHooks();
        this._bindDelegatedEvents();
    }

    async _onClose(options) {
        this._unregisterHooks();
        return super._onClose(options);
    }

    _registerHooks() {
        if (this._hookIds.length) return;

        const isTrackedActor = (actor) => {
            if (!actor) return false;
            const tracked = this.userConfig.actorUuids;
            if (tracked.includes(actor.uuid)) return true;
            // Match synthetic token actors when a Token UUID was stored
            if (actor.parent?.uuid && tracked.includes(actor.parent.uuid)) return true;
            return false;
        };

        const rerenderIfTracked = (actor) => {
            if (!isTrackedActor(actor)) return;
            // Defer one microtask so Foundry completes prepareDerivedData() on the Actor/Items
            queueMicrotask(() => this.render({ force: false }));
        };

        const onActorUpdate = Hooks.on("updateActor", (actor) => rerenderIfTracked(actor));
        const onActorDelete = Hooks.on("deleteActor", (actor) => rerenderIfTracked(actor));
        const onTokenUpdate = Hooks.on("updateToken", (tokenDoc) => rerenderIfTracked(tokenDoc?.actor));
        const onTokenDelete = Hooks.on("deleteToken", (tokenDoc) => rerenderIfTracked(tokenDoc?.actor));
        const onItemUpdate = Hooks.on("updateItem", (item) => rerenderIfTracked(item.parent));
        const onItemCreate = Hooks.on("createItem", (item) => rerenderIfTracked(item.parent));
        const onItemDelete = Hooks.on("deleteItem", (item) => rerenderIfTracked(item.parent));
        const onEffectUpdate = Hooks.on("updateActiveEffect", (effect) => rerenderIfTracked(effect.parent));
        const onEffectCreate = Hooks.on("createActiveEffect", (effect) => rerenderIfTracked(effect.parent));
        const onEffectDelete = Hooks.on("deleteActiveEffect", (effect) => rerenderIfTracked(effect.parent));
        const onUserUpdate = Hooks.on("updateUser", (user, changes) => {
            if (user.id === game.user.id && foundry.utils.hasProperty(changes, `flags.${CONFIG.flagScope}.${CONFIG.flagKey}`)) {
                this._cachedConfig = null;
                this.render({ force: false });
            }
            if ("active" in changes) {
                this.render({ force: false });
            }
        });

        this._hookIds = [
            ["updateActor", onActorUpdate],
            ["deleteActor", onActorDelete],
            ["updateToken", onTokenUpdate],
            ["deleteToken", onTokenDelete],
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
            const doc = await fromUuid(uuid);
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
        const isCompact = Boolean(cfg.compactMode);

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

          <button type="button" class="dh-po-btn ${isCompact ? "is-active" : ""}" data-action="toggleCompact" title="Switch between Full card view and Compact table view">
            <i class="fa-solid ${isCompact ? "fa-table-cells-large" : "fa-table-list"}"></i>
            <span>View: <strong>${isCompact ? "Compact" : "Full"}</strong></span>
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

        let bodyHTML = "";
        if (!members.length) {
            bodyHTML = `
        <div class="dh-po-empty">
          <i class="fa-solid fa-users-viewfinder"></i>
          <p>${totalCount === 0
                    ? "Drag and drop PC Actors from the sidebar (or Tokens from the canvas) into this window."
                    : "No tracked characters match the active 'Online Only' filter."}</p>
        </div>`;
        } else if (isCompact) {
            bodyHTML = this._renderCompactTable(members, cfg);
        } else {
            bodyHTML = `<div class="dh-po-grid">${members.map((m) => this._renderMemberCard(m, cfg)).join("")}</div>`;
        }

        const wrapper = document.createElement("div");
        wrapper.className = "dh-po-container";
        wrapper.innerHTML = `${toolbarHTML}${bodyHTML}`;
        return wrapper;
    }

    _renderHeaderBlock(m, { compact = false } = {}) {
        const debugBtn = CONFIG.debugMode
            ? `<button type="button" class="dh-icon-btn" data-action="debugDump" data-uuid="${escapeHTML(m.uuid)}" title="Dump Derived & Raw Schema to Console (F12)">
           <i class="fa-solid fa-code"></i>
         </button>`
            : "";

        return `
      <div class="dh-pc-header ${compact ? "is-compact" : ""}">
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
          <button type="button" class="dh-icon-btn" data-action="inspectLoadout" data-uuid="${escapeHTML(m.uuid)}" title="Popout Full Loadout, Features & Inventory">
            <i class="fa-solid fa-up-right-from-square"></i>
          </button>
          <button type="button" class="dh-icon-btn is-danger" data-action="removeActor" data-uuid="${escapeHTML(m.uuid)}" title="Remove from Tracker">
            <i class="fa-solid fa-xmark"></i>
          </button>
        </div>
      </div>
    `;
    }

    _renderProgressBar(current, max, cssClass, tooltipPrefix, extraClass = "") {
        const safeMax = Math.max(0, Number(max ?? 0));
        const safeCur = Math.max(0, Number(current ?? 0));
        const pct = safeMax > 0 ? Math.min(100, Math.round((safeCur / safeMax) * 100)) : 0;
        const label = safeMax > 0 ? `${safeCur}/${safeMax}` : `${safeCur}`;

        return `
      <div class="dh-bar-cell ${cssClass} ${extraClass}" title="${escapeHTML(tooltipPrefix)}: ${escapeHTML(label)}">
        <div class="dh-bar-fill" style="width: ${pct}%;"></div>
        <span class="dh-bar-text">${escapeHTML(label)}</span>
      </div>
    `;
    }

    _renderCompactTable(members, cfg) {
        const isDraggable = cfg.sortMode === "manual";

        const rowsHTML = members
            .map(
                (m) => `
        <div class="dh-compact-row dh-reorderable" data-uuid="${escapeHTML(m.uuid)}" ${isDraggable ? 'draggable="true"' : ""}>
          <div class="dh-compact-col is-char">
            ${this._renderHeaderBlock(m, { compact: true })}
          </div>
          <div class="dh-compact-col is-stat">
            ${this._renderProgressBar(m.hp.value, m.hp.max, "is-hp", "Marked HP")}
          </div>
          <div class="dh-compact-col is-stat">
            ${this._renderProgressBar(m.stress.value, m.stress.max, "is-stress", "Marked Stress")}
          </div>
          <div class="dh-compact-col is-stat">
            ${this._renderProgressBar(m.armor.value, m.armor.max, "is-armor", `Marked Armor (${m.armor.label})`)}
          </div>
          <div class="dh-compact-col is-stat">
            ${this._renderProgressBar(m.hope.value, m.hope.max, "is-hope", "Current Hope")}
          </div>
        </div>
      `
            )
            .join("");

        return `
      <div class="dh-compact-table">
        <div class="dh-compact-thead">
          <div class="dh-compact-th is-char">Character</div>
          <div class="dh-compact-th is-stat">HP</div>
          <div class="dh-compact-th is-stat">Stress</div>
          <div class="dh-compact-th is-stat">Armor</div>
          <div class="dh-compact-th is-stat">Hope</div>
        </div>
        <div class="dh-compact-tbody">
          ${rowsHTML}
        </div>
      </div>
    `;
    }

    _renderItemEntry(actorUuid, item) {
        return `
      <div role="button" tabindex="0"
        class="dh-entry-row is-${escapeHTML(item.type)} ${item.isEquipped ? "is-equipped" : ""} ${item.isDepleted ? "is-depleted" : ""}"
        data-action="inspectCard"
        data-uuid="${escapeHTML(actorUuid)}"
        data-item-id="${escapeHTML(item.id)}"
        title="Click to inspect ${escapeHTML(item.name)}">
        <img class="dh-entry-img" src="${escapeHTML(item.img)}" alt="" loading="lazy" />
        <div class="dh-entry-body">
          <span class="dh-entry-name">${escapeHTML(item.name)}</span>
          <span class="dh-entry-sub">${escapeHTML(item.subtitle)}</span>
        </div>
        ${item.usageLabel ? `<span class="dh-entry-uses">${escapeHTML(item.usageLabel)}</span>` : ""}
      </div>
    `;
    }

    _renderCollapsibleSection({ sectionKey, title, icon, items, actorUuid, isCollapsed, emptyText }) {
        const listHTML = items.length
            ? items.map((item) => this._renderItemEntry(actorUuid, item)).join("")
            : `<div class="dh-po-muted">${escapeHTML(emptyText)}</div>`;

        return `
      <section class="dh-pc-section ${isCollapsed ? "is-collapsed" : ""}">
        <div role="button" tabindex="0"
          class="dh-section-toggle"
          data-action="toggleSection"
          data-section="${escapeHTML(sectionKey)}"
          aria-expanded="${!isCollapsed}"
          title="${isCollapsed ? `Expand ${title}` : `Collapse ${title}`}">
          <span class="dh-section-title">
            <i class="fa-solid ${isCollapsed ? "fa-caret-right" : "fa-caret-down"} dh-caret"></i>
            <i class="${escapeHTML(icon)} dh-sec-icon"></i>
            <span>${escapeHTML(title)}</span>
          </span>
          <span class="dh-section-count">${items.length}</span>
        </div>
        <div class="dh-section-body">
          ${listHTML}
        </div>
      </section>
    `;
    }

    _renderMemberCard(m, cfg) {
        const isDraggable = cfg.sortMode === "manual";

        const renderPips = (current, max, cssClass, tooltipPrefix) => {
            if (!max || max <= 0) return `<span class="dh-po-num">${current}</span>`;
            if (max > CONFIG.maxInlinePips) {
                return `${this._renderProgressBar(current, max, cssClass, tooltipPrefix, "is-inline")}`;
            }
            const filled = Math.min(Math.max(current, 0), max);
            let pips = "";
            for (let i = 0; i < max; i++) {
                pips += `<span class="dh-pip ${cssClass} ${i < filled ? "is-filled" : ""}"></span>`;
            }
            return `<div class="dh-pip-row" title="${escapeHTML(tooltipPrefix)}: ${current} / ${max}">${pips}</div><span class="dh-po-num">${current}/${max}</span>`;
        };

        const loadoutSection = this._renderCollapsibleSection({
            sectionKey: "loadout",
            title: "Loadout",
            icon: "fa-solid fa-clone",
            items: m.loadoutCards,
            actorUuid: m.uuid,
            isCollapsed: Boolean(cfg.collapsed?.loadout),
            emptyText: "No active domain cards",
        });

        const featuresSection = this._renderCollapsibleSection({
            sectionKey: "features",
            title: "Features",
            icon: "fa-solid fa-star",
            items: m.features,
            actorUuid: m.uuid,
            isCollapsed: Boolean(cfg.collapsed?.features),
            emptyText: "No active features",
        });

        const inventorySection = this._renderCollapsibleSection({
            sectionKey: "inventory",
            title: "Inventory",
            icon: "fa-solid fa-suitcase",
            items: m.inventory,
            actorUuid: m.uuid,
            isCollapsed: Boolean(cfg.collapsed?.inventory),
            emptyText: "No inventory items",
        });

        return `
      <article class="dh-pc-card dh-reorderable" data-uuid="${escapeHTML(m.uuid)}" ${isDraggable ? 'draggable="true"' : ""}>
        ${this._renderHeaderBlock(m)}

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

        ${loadoutSection}
        ${featuresSection}
        ${inventorySection}
      </article>
    `;
    }

    _replaceHTML(result, content, options) {
        content.replaceChildren(result);
    }

    /* --------------------------- Drag & Drop & Keyboard --------------------- */

    _bindDelegatedEvents() {
        const root = this.element;
        if (!root) return;

        // Keyboard activation for accessible role="button" elements
        root.addEventListener("keydown", (ev) => {
            if (ev.key !== "Enter" && ev.key !== " ") return;
            const btn = ev.target.closest("[role='button'][data-action]");
            if (!btn) return;
            ev.preventDefault();
            btn.click();
        });

        // Delegated card/row reordering in Manual sort mode
        root.addEventListener("dragstart", (ev) => {
            if (this.userConfig.sortMode !== "manual") return;
            const el = ev.target.closest(".dh-reorderable[draggable='true']");
            if (!el) return;
            this._draggedUuid = el.dataset.uuid;
            el.classList.add("is-dragging");
            ev.dataTransfer.effectAllowed = "move";
            ev.dataTransfer.setData("text/plain", JSON.stringify({ type: "DHCardReorder", uuid: this._draggedUuid }));
        });

        root.addEventListener("dragend", () => {
            this._draggedUuid = null;
            root.querySelectorAll(".dh-reorderable").forEach((c) => c.classList.remove("is-dragging", "is-drag-over"));
        });

        root.addEventListener("dragover", (ev) => {
            if (!this._draggedUuid) return;
            const el = ev.target.closest(".dh-reorderable");
            if (!el || this._draggedUuid === el.dataset.uuid) return;
            ev.preventDefault();
            el.classList.add("is-drag-over");
        });

        root.addEventListener("dragleave", (ev) => {
            const el = ev.target.closest(".dh-reorderable");
            if (!el) return;
            if (!ev.relatedTarget || !el.contains(ev.relatedTarget)) {
                el.classList.remove("is-drag-over");
            }
        });

        root.addEventListener("drop", async (ev) => {
            if (!this._draggedUuid) return;
            const el = ev.target.closest(".dh-reorderable");
            if (!el || this._draggedUuid === el.dataset.uuid) return;

            ev.preventDefault();
            ev.stopPropagation();

            const targetUuid = el.dataset.uuid;
            const list = [...this.userConfig.actorUuids];
            const fromIdx = list.indexOf(this._draggedUuid);
            const toIdx = list.indexOf(targetUuid);

            if (fromIdx !== -1 && toIdx !== -1) {
                const [moved] = list.splice(fromIdx, 1);
                list.splice(toIdx, 0, moved);
                await this.updateUserConfig({ actorUuids: list });
            }
        });
    }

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
    }

    async #onDropExternal(event) {
        let data;
        try {
            data = JSON.parse(event.dataTransfer.getData("text/plain"));
        } catch {
            return;
        }

        if (!data || data.type === "DHCardReorder") return;

        if (typeof data.uuid === "string" && data.uuid.startsWith("Compendium.")) {
            ui.notifications.warn("Import the Actor into the World before adding it to the Party Overview.");
            return;
        }

        let actor = null;
        if (data.type === "Actor") {
            actor = await fromUuid(data.uuid);
        } else if (data.type === "Token") {
            const tokenDoc = await fromUuid(data.uuid);
            actor = tokenDoc?.actor ?? null;
        }

        if (!actor) {
            ui.notifications.warn("Only World Actors or Canvas Tokens can be dropped into the Party Overview.");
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

    static async #onToggleCompact() {
        await this.updateUserConfig({ compactMode: !this.userConfig.compactMode });
    }

    static async #onToggleSection(event, target) {
        const sectionKey = target.dataset.section;
        if (!sectionKey) return;
        const currentCollapsed = this.userConfig.collapsed ?? {};
        await this.updateUserConfig({
            collapsed: {
                ...currentCollapsed,
                [sectionKey]: !currentCollapsed[sectionKey],
            },
        });
    }

    static async #onRemoveActor(event, target) {
        const uuid = target.dataset.uuid;
        const doc = await fromUuid(uuid);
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
        const doc = await fromUuid(target.dataset.uuid);
        const actor = doc instanceof Actor ? doc : doc?.actor;
        actor?.sheet?.render(true);
    }

    static async #onInspectLoadout(event, target) {
        const doc = await fromUuid(target.dataset.uuid);
        const actor = doc instanceof Actor ? doc : doc?.actor;
        if (!actor) return;

        const telemetry = extractActorTelemetry(actor);

        const renderGroup = (title, items) => {
            if (!items.length) return "";
            const cards = items
                .map(
                    (item) => `
          <div style="border:1px solid var(--color-border-light-tertiary); border-radius:6px; padding:8px 10px; margin-bottom:8px; background:rgba(0,0,0,0.18);">
            <div style="display:flex; align-items:center; gap:8px; margin-bottom:6px;">
              <img src="${escapeHTML(item.img)}" alt="" style="width:28px; height:28px; min-width:28px; border-radius:4px; object-fit:cover; border:1px solid rgba(255,255,255,0.2);" />
              <div style="flex:1; min-width:0;">
                <div style="font-weight:700; font-size:1.02em;">${escapeHTML(item.name)}</div>
                <div style="font-size:0.82em; opacity:0.8;">${escapeHTML(item.subtitle)}</div>
              </div>
              ${item.usageLabel ? `<span style="padding:2px 6px; border-radius:4px; font-weight:700; font-size:0.82em; background:rgba(212,175,55,0.25); color:#f2cc60;">${escapeHTML(item.usageLabel)}</span>` : ""}
            </div>
            <div style="font-size:0.92em; line-height:1.4;">${item.description}</div>
          </div>`
                )
                .join("");
            return `<h3 style="margin:6px 0 8px; font-size:0.95em; text-transform:uppercase; letter-spacing:0.05em; opacity:0.85;">${escapeHTML(title)} (${items.length})</h3>${cards}`;
        };

        const contentHTML =
            renderGroup("Loadout", telemetry.loadoutCards) +
            renderGroup("Features", telemetry.features) +
            renderGroup("Inventory", telemetry.inventory) ||
            `<p>No active loadout items, features, or inventory found on ${escapeHTML(actor.name)}.</p>`;

        new foundry.applications.api.DialogV2({
            window: {
                title: `${actor.name} — Loadout, Features & Inventory`,
                icon: "fa-solid fa-layer-group",
                resizable: true,
            },
            position: { width: 540, height: 580 },
            content: `<div style="max-height:500px; overflow-y:auto; padding-right:4px;">${contentHTML}</div>`,
            buttons: [{ action: "close", label: "Close", default: true }],
        }).render(true);
    }

    static async #onInspectCard(event, target) {
        const doc = await fromUuid(target.dataset.uuid);
        const actor = doc instanceof Actor ? doc : doc?.actor;
        if (!actor) return;

        const telemetry = extractActorTelemetry(actor);
        const allItems = [...telemetry.loadoutCards, ...telemetry.features, ...telemetry.inventory];
        const item = allItems.find((i) => i.id === target.dataset.itemId);
        if (!item) return;

        new foundry.applications.api.DialogV2({
            window: {
                title: `${actor.name} — ${item.name}`,
                icon: "fa-solid fa-scroll",
                resizable: true,
            },
            position: { width: 440 },
            content: `
        <div style="display:flex; flex-direction:column; gap:10px;">
          <div style="display:flex; align-items:center; gap:10px; border-bottom:1px solid var(--color-border-light-tertiary); padding-bottom:8px;">
            <img src="${escapeHTML(item.img)}" alt="" style="width:36px; height:36px; min-width:36px; border-radius:6px; object-fit:cover; border:1px solid rgba(255,255,255,0.2);" />
            <div style="flex:1;">
              <div style="font-weight:700; font-size:1.05em;">${escapeHTML(item.name)}</div>
              <div style="font-size:0.85em; opacity:0.82;">${escapeHTML(item.subtitle)}</div>
            </div>
            ${item.usageLabel ? `<span style="padding:2px 7px; border-radius:4px; font-weight:700; font-size:0.85em; background:rgba(212,175,55,0.25); color:#f2cc60;">${escapeHTML(item.usageLabel)}</span>` : ""}
          </div>
          <div style="line-height:1.45; max-height:380px; overflow-y:auto;">${item.description}</div>
        </div>
      `,
            buttons: [{ action: "close", label: "Close", default: true }],
        }).render(true);
    }

    static async #onDebugDump(event, target) {
        const doc = await fromUuid(target.dataset.uuid);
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
        document.getElementById(styleId)?.remove();

        const style = document.createElement("style");
        style.id = styleId;
        style.textContent = `
      #${CONFIG.appId} {
        max-height: 85vh;
      }
      #${CONFIG.appId} .window-content {
        overflow-y: auto;
        overflow-x: hidden;
        min-height: 0;
        scrollbar-gutter: stable;
      }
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
        flex-wrap: wrap;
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
        grid-template-columns: repeat(auto-fill, minmax(285px, 1fr));
        gap: 10px;
        align-items: start;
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
        background: rgba(20, 20, 26, 0.78);
        border: 1px solid rgba(255, 255, 255, 0.12);
        transition: transform 0.12s ease, border-color 0.12s ease;
        overflow: hidden;
      }
      #${CONFIG.appId} .dh-reorderable[draggable="true"] {
        cursor: grab;
      }
      #${CONFIG.appId} .dh-reorderable.is-dragging {
        opacity: 0.45;
      }
      #${CONFIG.appId} .dh-reorderable.is-drag-over {
        border-color: #d4af37;
        box-shadow: 0 0 0 1px #d4af37;
      }

      /* Shared Character Header Block (Used in Full Cards & Compact Table Rows) */
      #${CONFIG.appId} .dh-pc-header {
        display: flex;
        align-items: center;
        gap: 8px;
        min-width: 0;
      }
      #${CONFIG.appId} .dh-pc-avatar {
        width: 42px;
        height: 42px;
        min-width: 42px;
        max-width: 42px;
        border-radius: 6px;
        object-fit: cover;
        border: 1px solid rgba(255, 255, 255, 0.22);
        cursor: pointer;
        flex: 0 0 42px;
      }
      #${CONFIG.appId} .dh-pc-header.is-compact .dh-pc-avatar {
        width: 34px;
        height: 34px;
        min-width: 34px;
        max-width: 34px;
        flex: 0 0 34px;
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
      #${CONFIG.appId} .dh-pc-header.is-compact .dh-pc-name {
        font-size: 0.92rem;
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
      #${CONFIG.appId} .dh-pc-header.is-compact .dh-pc-substats {
        font-size: 0.74rem;
        gap: 8px;
      }
      #${CONFIG.appId} .dh-pc-card-actions {
        display: flex;
        gap: 3px;
        align-self: center;
        flex-shrink: 0;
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

      /* Compact Mode Aligned Table & Progress Bars */
      #${CONFIG.appId} .dh-compact-table {
        display: flex;
        flex-direction: column;
        border-radius: 8px;
        overflow-x: auto;
        border: 1px solid rgba(255, 255, 255, 0.12);
        background: rgba(20, 20, 26, 0.78);
      }
      #${CONFIG.appId} .dh-compact-thead,
      #${CONFIG.appId} .dh-compact-row {
        display: grid;
        grid-template-columns: minmax(250px, 2.2fr) repeat(4, minmax(84px, 1fr));
        align-items: center;
        gap: 8px;
        padding: 6px 10px;
      }
      #${CONFIG.appId} .dh-compact-thead {
        position: sticky;
        top: 0;
        z-index: 2;
        background: rgba(12, 12, 16, 0.94);
        border-bottom: 1px solid rgba(255, 255, 255, 0.14);
        font-size: 0.75rem;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.05em;
        opacity: 0.9;
      }
      #${CONFIG.appId} .dh-compact-th.is-stat {
        text-align: center;
      }
      #${CONFIG.appId} .dh-compact-row {
        border-bottom: 1px solid rgba(255, 255, 255, 0.07);
        transition: background 0.1s ease, border-color 0.1s ease;
      }
      #${CONFIG.appId} .dh-compact-row:last-child {
        border-bottom: none;
      }
      #${CONFIG.appId} .dh-compact-row:hover {
        background: rgba(255, 255, 255, 0.04);
      }
      #${CONFIG.appId} .dh-bar-cell {
        position: relative;
        height: 24px;
        border-radius: 5px;
        overflow: hidden;
        background: rgba(0, 0, 0, 0.42);
        border: 1px solid rgba(255, 255, 255, 0.16);
        display: flex;
        align-items: center;
        justify-content: center;
      }
      #${CONFIG.appId} .dh-bar-cell.is-inline {
        grid-column: 2 / -1;
        height: 18px;
      }
      #${CONFIG.appId} .dh-bar-fill {
        position: absolute;
        top: 0;
        left: 0;
        bottom: 0;
        transition: width 0.2s ease;
        pointer-events: none;
      }
      #${CONFIG.appId} .dh-bar-cell.is-hp .dh-bar-fill {
        background: rgba(218, 54, 51, 0.75);
      }
      #${CONFIG.appId} .dh-bar-cell.is-stress .dh-bar-fill {
        background: rgba(137, 87, 229, 0.75);
      }
      #${CONFIG.appId} .dh-bar-cell.is-armor .dh-bar-fill {
        background: rgba(56, 139, 253, 0.75);
      }
      #${CONFIG.appId} .dh-bar-cell.is-hope .dh-bar-fill {
        background: rgba(212, 175, 55, 0.75);
      }
      #${CONFIG.appId} .dh-bar-text {
        position: relative;
        z-index: 1;
        font-variant-numeric: tabular-nums;
        font-weight: 700;
        font-size: 0.8rem;
        color: #ffffff;
        text-shadow: 0 1px 2px rgba(0, 0, 0, 0.9);
      }

      /* Full Card Resources (Pips) */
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

      /* Collapsible Sections */
      #${CONFIG.appId} .dh-pc-section {
        display: flex;
        flex-direction: column;
        gap: 4px;
        border-top: 1px solid rgba(255, 255, 255, 0.08);
        padding-top: 6px;
      }
      #${CONFIG.appId} .dh-section-toggle {
        display: flex;
        justify-content: space-between;
        align-items: center;
        width: 100%;
        padding: 4px 6px;
        border-radius: 4px;
        background: rgba(255, 255, 255, 0.04);
        cursor: pointer;
        user-select: none;
        font-size: 0.74rem;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.04em;
        opacity: 0.88;
      }
      #${CONFIG.appId} .dh-section-toggle:hover {
        background: rgba(255, 255, 255, 0.1);
        opacity: 1;
      }
      #${CONFIG.appId} .dh-section-title {
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }
      #${CONFIG.appId} .dh-caret {
        width: 10px;
        text-align: center;
        opacity: 0.75;
      }
      #${CONFIG.appId} .dh-sec-icon {
        color: #d4af37;
        font-size: 0.72rem;
      }
      #${CONFIG.appId} .dh-section-count {
        padding: 1px 6px;
        border-radius: 999px;
        font-size: 0.7rem;
        background: rgba(255, 255, 255, 0.1);
      }
      #${CONFIG.appId} .dh-pc-section.is-collapsed .dh-section-body {
        display: none;
      }
      #${CONFIG.appId} .dh-section-body {
        display: flex;
        flex-direction: column;
        gap: 4px;
      }

      /* Rich Capability / Card / Inventory Entry Rows */
      #${CONFIG.appId} .dh-entry-row {
        display: flex;
        align-items: center;
        gap: 8px;
        width: 100%;
        box-sizing: border-box;
        padding: 4px 6px;
        border-radius: 5px;
        background: rgba(255, 255, 255, 0.045);
        border: 1px solid rgba(255, 255, 255, 0.09);
        cursor: pointer;
        user-select: none;
        overflow: hidden;
        transition: background 0.1s ease, border-color 0.1s ease;
      }
      #${CONFIG.appId} .dh-entry-row.is-domainCard {
        border-left: 3px solid #d4af37;
      }
      #${CONFIG.appId} .dh-entry-row.is-feature {
        border-left: 3px solid #58a6ff;
      }
      #${CONFIG.appId} .dh-entry-row.is-weapon,
      #${CONFIG.appId} .dh-entry-row.is-armor,
      #${CONFIG.appId} .dh-entry-row.is-consumable,
      #${CONFIG.appId} .dh-entry-row.is-loot {
        border-left: 3px solid #3fb950;
      }
      #${CONFIG.appId} .dh-entry-row:hover {
        background: rgba(255, 255, 255, 0.12);
        border-color: rgba(255, 255, 255, 0.25);
      }
      #${CONFIG.appId} .dh-entry-row.is-depleted {
        opacity: 0.5;
      }
      #${CONFIG.appId} .dh-entry-row.is-depleted .dh-entry-name {
        text-decoration: line-through;
      }
      #${CONFIG.appId} .dh-entry-img {
        flex: 0 0 24px;
        width: 24px;
        height: 24px;
        min-width: 24px;
        max-width: 24px;
        min-height: 24px;
        max-height: 24px;
        margin: 0;
        border: 1px solid rgba(255, 255, 255, 0.18);
        border-radius: 4px;
        object-fit: cover;
        background: rgba(0, 0, 0, 0.35);
      }
      #${CONFIG.appId} .dh-entry-body {
        display: flex;
        flex-direction: column;
        flex: 1 1 auto;
        min-width: 0;
        line-height: 1.25;
      }
      #${CONFIG.appId} .dh-entry-name {
        font-size: 0.8rem;
        font-weight: 600;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      #${CONFIG.appId} .dh-entry-sub {
        font-size: 0.69rem;
        opacity: 0.68;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      #${CONFIG.appId} .dh-entry-uses {
        flex: 0 0 auto;
        padding: 2px 6px;
        border-radius: 4px;
        font-weight: 700;
        font-size: 0.72rem;
        background: rgba(212, 175, 55, 0.22);
        border: 1px solid rgba(212, 175, 55, 0.45);
        color: #f2cc60;
        font-variant-numeric: tabular-nums;
      }
      #${CONFIG.appId} .dh-po-muted {
        font-size: 0.76rem;
        font-style: italic;
        opacity: 0.55;
        padding: 2px 6px;
      }
    `;
        document.head.appendChild(style);
    }
}

/* -------------------------------------------------------------------------- */
/*  Macro Execution Entrypoint                                                */
/* -------------------------------------------------------------------------- */

(async () => {
    const existingApp = foundry.applications.instances.get(CONFIG.appId);
    if (existingApp) {
        await existingApp.close({ animate: false });
    }
    new DaggerheartPartyOverviewApp().render({ force: true });
})();