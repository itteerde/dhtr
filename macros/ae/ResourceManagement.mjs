/**
 * Daggerheart Party Inventory & Wealth Observer
 * Foundry VTT v14+ (ApplicationV2 + DialogV2)
 *
 * suggested icon: icons/containers/chest/chest-reinforced-steel-red.webp
 */

const CONFIG = {
    // User flag persistence settings
    flagScope: "world",
    flagKey: "dhPartyInventoryObserver",

    // Confirmation threshold when importing actors from a folder or bulk paste
    bulkAddConfirmThreshold: 10,

    // Daggerheart item types to include in the party inventory scan.
    // Set to null or [] to include ALL item types on the actors.
    includedItemTypes: ["consumable", "loot", "weapon", "armor", "equipment"],

    // Property paths checked in order to determine item stack quantity (defaults to 1)
    quantityPaths: ["system.quantity", "system.qty", "system.amount"],

    // ChatMessage report formatting & labels
    chatReport: {
        characterColumnLabel: "#",
        heldItemsColumnLabel: "Held Items",
        quantityColumnLabel: "∑",
        totalRowLabel: "∑",
        thumbnailSizePx: 30,
        showOwnerInTooltip: true
    },

    // Daggerheart currency configuration
    // Checks `actor.system.gold` first, then `actor.system.currency`
    currency: {
        enabled: true,
        containerPaths: ["system.gold", "system.currency"],
        denominations: [
            { key: "chests", label: "Chests", short: "Chests", icon: "fa-solid fa-treasure-chest" },
            { key: "bags", label: "Bags", short: "Bags", icon: "fa-solid fa-sack" },
            { key: "handfuls", label: "Handfuls", short: "Handfuls", icon: "fa-solid fa-hand-holding-dollar" },
            { key: "coins", label: "Coins", short: "Coins", icon: "fa-solid fa-coins" }
        ]
    },

    // Window UI defaults
    windowTitle: "Daggerheart Party Inventory Observer",
    windowId: "dh-party-inventory-observer",
    styleId: "dh-party-inventory-observer-styles",
    windowWidth: 850,
    windowHeight: 680
};

// ---------------------------------------------------------------------------
// Helpers: Styles, Persistence, Normalization & Currency
// ---------------------------------------------------------------------------

function ensureStylesInjected() {
    if (document.getElementById(CONFIG.styleId)) return;

    const style = document.createElement("style");
    style.id = CONFIG.styleId;
    style.textContent = `
      .dh-obs-root {
        display: flex;
        flex-direction: column;
        gap: 10px;
        height: 100%;
        padding: 10px;
        box-sizing: border-box;
        font-size: 13px;
      }
      .dh-obs-top {
        display: flex;
        flex-direction: column;
        gap: 6px;
        padding: 8px;
        border: 1px dashed var(--color-border-light-tertiary, #7a7971);
        border-radius: 6px;
        background: rgba(0, 0, 0, 0.08);
      }
      .dh-obs-top.drag-hover {
        border-color: var(--color-shadow-primary, #ff6400);
        background: rgba(255, 100, 0, 0.12);
      }
      .dh-input-row {
        display: flex;
        gap: 6px;
        align-items: center;
      }
      .dh-input-row input[type="text"] {
        flex: 1;
      }
      .dh-actor-chips {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        margin-top: 2px;
      }
      .dh-actor-chip {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 3px 8px;
        border-radius: 14px;
        background: rgba(0, 0, 0, 0.22);
        border: 1px solid rgba(255, 255, 255, 0.15);
      }
      .dh-actor-chip img {
        width: 18px;
        height: 18px;
        border-radius: 50%;
        object-fit: cover;
        border: none;
      }
      .dh-money-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 8px;
        padding: 6px 10px;
        border-radius: 6px;
        background: rgba(216, 195, 158, 0.12);
        border: 1px solid rgba(216, 195, 158, 0.32);
      }
      .dh-money-totals {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 12px;
      }
      .dh-money-pill {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        font-weight: 600;
      }
      .dh-icon-btn {
        background: none;
        border: none;
        padding: 2px 4px;
        cursor: pointer;
        color: inherit;
        opacity: 0.78;
        line-height: 1;
      }
      .dh-icon-btn:hover {
        opacity: 1;
        color: #ff9d4d;
      }
      .dh-obs-columns {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 10px;
        flex: 1;
        min-height: 0;
      }
      .dh-panel {
        display: flex;
        flex-direction: column;
        border: 1px solid rgba(255, 255, 255, 0.15);
        border-radius: 6px;
        background: rgba(0, 0, 0, 0.06);
        min-height: 0;
      }
      .dh-panel-header {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 6px;
        padding: 6px 8px;
        border-bottom: 1px solid rgba(255, 255, 255, 0.12);
        font-weight: bold;
      }
      .dh-panel-subbar {
        padding: 4px 8px;
        border-bottom: 1px solid rgba(255, 255, 255, 0.08);
        display: flex;
        gap: 6px;
        align-items: center;
      }
      .dh-panel-list {
        flex: 1;
        overflow-y: auto;
        padding: 4px 8px;
        display: flex;
        flex-direction: column;
        gap: 4px;
      }
      .dh-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        padding: 4px 6px;
        border-radius: 4px;
        background: rgba(255, 255, 255, 0.04);
      }
      .dh-row:hover {
        background: rgba(255, 255, 255, 0.09);
      }
      .dh-row-main {
        display: flex;
        align-items: center;
        gap: 6px;
        flex: 1;
        min-width: 0;
      }
      .dh-truncate {
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .dh-badge {
        font-size: 11px;
        padding: 1px 5px;
        border-radius: 4px;
        background: rgba(255, 255, 255, 0.12);
        opacity: 0.85;
        flex-shrink: 0;
      }
      .dh-group-link {
        cursor: pointer;
        font-weight: 600;
        text-decoration: underline dotted;
      }
      .dh-group-link:hover {
        color: #ff9d4d;
      }
      .dh-muted {
        opacity: 0.65;
        font-style: italic;
        padding: 8px 4px;
      }
    `;
    document.head.appendChild(style);
}

function getPersistedState() {
    const raw = game.user.getFlag(CONFIG.flagScope, CONFIG.flagKey);
    return {
        actorIds: Array.isArray(raw?.actorIds) ? [...raw.actorIds] : [],
        groups: Array.isArray(raw?.groups) ? foundry.utils.deepClone(raw.groups) : []
    };
}

async function savePersistedState(state) {
    try {
        await game.user.setFlag(CONFIG.flagScope, CONFIG.flagKey, {
            actorIds: [...new Set(state.actorIds)],
            groups: state.groups
        });
    } catch (err) {
        console.error("DHInventoryObserver | Failed to save persisted state:", err);
        ui.notifications.error("Failed to save Party Inventory state. Check console for details.");
    }
}

function normalizeItemName(name) {
    return String(name ?? "")
        .toLowerCase()
        .replace(/\s*[\(\[\{][^\)\]\}]*[\)\]\}]\s*/g, " ")
        .replace(/\s+/g, " ")
        .trim();
}

function buildItemMatcher(item) {
    const normName = normalizeItemName(item.name);
    const type = item.type || "item";
    return {
        key: `${type}::${normName}`,
        type,
        sampleName: item.name
    };
}

function getItemQuantity(item) {
    for (const path of CONFIG.quantityPaths) {
        const val = foundry.utils.getProperty(item, path);
        if (val !== null && val !== undefined && val !== "" && typeof val !== "boolean") {
            const num = Number(val);
            if (Number.isFinite(num)) return num;
        }
    }
    return 1;
}

function getActorCurrency(actor) {
    let rawContainer = null;
    for (const path of CONFIG.currency.containerPaths) {
        const candidate = foundry.utils.getProperty(actor, path);
        if (candidate && typeof candidate === "object") {
            rawContainer = candidate;
            break;
        }
    }

    const values = {};
    for (const denom of CONFIG.currency.denominations) {
        const val = Number(rawContainer?.[denom.key] ?? 0);
        values[denom.key] = Number.isFinite(val) ? val : 0;
    }
    return values;
}

function getActiveDenominations(actors) {
    return CONFIG.currency.denominations.filter((denom) => {
        if (["chests", "bags", "handfuls"].includes(denom.key)) return true;
        return actors.some((actor) => {
            for (const path of CONFIG.currency.containerPaths) {
                const obj = foundry.utils.getProperty(actor, path);
                if (obj && denom.key in obj) return true;
            }
            return false;
        });
    });
}

function isActorOwnerOnline(actor) {
    return game.users.some(
        (u) => !u.isGM && u.active && actor.testUserPermission(u, "OWNER")
    );
}

function getActorTooltip(actor) {
    if (!CONFIG.chatReport.showOwnerInTooltip) return actor.name;

    const owners = game.users.filter(
        (u) => !u.isGM && actor.testUserPermission(u, "OWNER")
    );
    const ownerNames = owners.map((u) => u.name).join(", ");
    return ownerNames ? `${actor.name} (${ownerNames})` : `${actor.name} (GM)`;
}

function renderActorThumbnail(actor) {
    const size = CONFIG.chatReport.thumbnailSizePx ?? 30;
    const tooltip = escapeHtml(getActorTooltip(actor));
    const src = escapeHtml(actor.img || "icons/svg/mystery-man.svg");
    return `<img src="${src}" alt="${escapeHtml(actor.name)}" title="${tooltip}" style="width:${size}px; height:${size}px; min-width:${size}px; min-height:${size}px; aspect-ratio:1/1; border-radius:4px; object-fit:cover; object-position:center; border:1px solid rgba(216,195,158,0.45); display:block; margin:0 auto;" />`;
}

function escapeHtml(str) {
    return foundry.utils.escapeHTML(String(str ?? ""));
}

// ---------------------------------------------------------------------------
// ChatMessage Whisper Selector & Polished Card Renderer
// ---------------------------------------------------------------------------

async function promptWhisperRecipients(defaultTitle = "Send Report to Chat") {
    const users = game.users.contents.filter((u) => u.id !== game.user.id);

    const userCheckboxes = users
        .map(
            (u) => `
      <label style="display: flex; align-items: center; gap: 6px; padding: 2px 0;">
        <input type="checkbox" name="recipientUser" value="${escapeHtml(u.id)}" disabled />
        <span style="display:inline-block; width:10px; height:10px; border-radius:50%; background:${escapeHtml(u.color?.css ?? "#999")};"></span>
        <span>${escapeHtml(u.name)} ${u.isGM ? "<em>(GM)</em>" : ""}</span>
      </label>
    `
        )
        .join("");

    const content = `
    <div style="display: flex; flex-direction: column; gap: 8px; font-size: 13px;">
      <div style="font-weight: bold;">Who should see this report?</div>
      <label style="display: flex; align-items: center; gap: 6px;">
        <input type="radio" name="whisperMode" value="all" checked />
        <span><strong>All Players</strong> (Public Chat Message)</span>
      </label>
      <label style="display: flex; align-items: center; gap: 6px;">
        <input type="radio" name="whisperMode" value="gm" />
        <span><strong>GM Only</strong></span>
      </label>
      <label style="display: flex; align-items: center; gap: 6px;">
        <input type="radio" name="whisperMode" value="owners" />
        <span><strong>Tracked Character Owners</strong> (plus you)</span>
      </label>
      <label style="display: flex; align-items: center; gap: 6px;">
        <input type="radio" name="whisperMode" value="custom" />
        <span><strong>Selected Users:</strong></span>
      </label>
      <div class="dh-custom-users" style="margin-left: 20px; max-height: 150px; overflow-y: auto; padding: 4px 8px; border: 1px solid rgba(255,255,255,0.15); border-radius: 4px; opacity: 0.55;">
        ${userCheckboxes || `<span style="opacity:0.7;">No other users in world.</span>`}
      </div>
    </div>
  `;

    return foundry.applications.api.DialogV2.prompt({
        window: {
            title: defaultTitle,
            icon: "fa-solid fa-paper-plane"
        },
        position: { width: 380 },
        content,
        render: (_event, dialog) => {
            const el = dialog.element;
            const radios = el.querySelectorAll('input[name="whisperMode"]');
            const customBox = el.querySelector(".dh-custom-users");
            const userInputs = el.querySelectorAll('input[name="recipientUser"]');

            const syncState = () => {
                const selected = el.querySelector('input[name="whisperMode"]:checked')?.value;
                const isCustom = selected === "custom";
                if (customBox) customBox.style.opacity = isCustom ? "1" : "0.55";
                for (const cb of userInputs) cb.disabled = !isCustom;
            };

            for (const r of radios) r.addEventListener("change", syncState);
            syncState();
        },
        ok: {
            label: "Post to Chat",
            icon: "fa-solid fa-comment-dots",
            callback: (_ev, button) => {
                const form = button.form;
                const mode = form.elements.whisperMode.value;
                const customIds = Array.from(
                    form.querySelectorAll('input[name="recipientUser"]:checked')
                ).map((cb) => cb.value);
                return { mode, customIds };
            }
        },
        rejectClose: false
    });
}

function resolveWhisperIds(selection, actors = []) {
    if (!selection || selection.mode === "all") return [];

    if (selection.mode === "gm") {
        return ChatMessage.getWhisperRecipients("GM").map((u) => u.id);
    }

    if (selection.mode === "owners") {
        const ownerIds = new Set([game.user.id]);
        for (const actor of actors) {
            for (const user of game.users) {
                if (!user.isGM && actor.testUserPermission(user, "OWNER")) {
                    ownerIds.add(user.id);
                }
            }
        }
        return Array.from(ownerIds);
    }

    if (selection.mode === "custom") {
        const ids = new Set([game.user.id, ...selection.customIds]);
        return Array.from(ids);
    }

    return [];
}

function buildPolishedChatCard({ title, subtitle, badgeText, columns, rows, footerRow }) {
    const headerCells = columns
        .map(
            (col, idx) =>
                `<th style="padding: 5px 6px; text-align: ${idx === 0 ? "center" : "right"}; font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; color: #d8c39e; border-bottom: 1px solid rgba(216,195,158,0.3);">${escapeHtml(col)}</th>`
        )
        .join("");

    const bodyRows = rows
        .map(
            (cells, rIdx) => `
      <tr style="background: ${rIdx % 2 === 0 ? "rgba(255,255,255,0.03)" : "transparent"};">
        ${cells
                    .map(
                        (cell, cIdx) =>
                            `<td style="padding: 4px 6px; text-align: ${cIdx === 0 ? "center" : "right"}; vertical-align: middle; border-bottom: 1px solid rgba(255,255,255,0.06);">${cell}</td>`
                    )
                    .join("")}
      </tr>
    `
        )
        .join("");

    const footerHtml = footerRow
        ? `
      <tfoot>
        <tr style="background: rgba(216, 195, 158, 0.12); font-weight: bold;">
          ${footerRow
            .map(
                (cell, cIdx) =>
                    `<td style="padding: 6px; text-align: ${cIdx === 0 ? "center" : "right"}; vertical-align: middle; border-top: 1px solid rgba(216,195,158,0.45); color: #f5e6c8;">${cell}</td>`
            )
            .join("")}
        </tr>
      </tfoot>
    `
        : "";

    return `
    <div style="
      background: linear-gradient(165deg, #1d1a24 0%, #141218 100%);
      border: 1px solid #8a6d3b;
      border-radius: 8px;
      padding: 10px 12px;
      color: #ece8e1;
      font-family: var(--font-primary, sans-serif);
      box-shadow: 0 2px 6px rgba(0,0,0,0.45);
    ">
      <div style="display: flex; justify-content: space-between; align-items: baseline; gap: 8px; border-bottom: 1px solid rgba(216,195,158,0.35); padding-bottom: 6px; margin-bottom: 6px;">
        <div style="font-size: 15px; font-weight: 700; color: #f5e6c8; letter-spacing: 0.02em;">
          ${escapeHtml(title)}
        </div>
        ${badgeText
            ? `<span style="font-size: 11px; font-weight: 700; padding: 2px 7px; border-radius: 10px; background: rgba(216,195,158,0.18); border: 1px solid rgba(216,195,158,0.4); color: #f5e6c8; white-space: nowrap;">${escapeHtml(badgeText)}</span>`
            : ""
        }
      </div>
      ${subtitle
            ? `<div style="font-size: 11px; color: #b8b0a4; margin-bottom: 8px; line-height: 1.35;">${subtitle}</div>`
            : ""
        }
      <table style="width: 100%; border-collapse: collapse; font-size: 12px;">
        <thead>
          <tr>${headerCells}</tr>
        </thead>
        <tbody>
          ${bodyRows}
        </tbody>
        ${footerHtml}
      </table>
    </div>
  `;
}

// ---------------------------------------------------------------------------
// ApplicationV2 Subclass
// ---------------------------------------------------------------------------

const { ApplicationV2, DialogV2 } = foundry.applications.api;

class DHInventoryObserverApp extends ApplicationV2 {
    static DEFAULT_OPTIONS = {
        id: CONFIG.windowId,
        classes: ["dh-inventory-observer"],
        tag: "div",
        window: {
            title: CONFIG.windowTitle,
            icon: "fa-solid fa-sack-dollar",
            resizable: true
        },
        position: {
            width: CONFIG.windowWidth,
            height: CONFIG.windowHeight
        },
        actions: {
            addFromInput: DHInventoryObserverApp.#onAddFromInput,
            removeActor: DHInventoryObserverApp.#onRemoveActor,
            toggleObserveItem: DHInventoryObserverApp.#onToggleObserveItem,
            showGroupReport: DHInventoryObserverApp.#onShowGroupReport,
            sendGroupToChat: DHInventoryObserverApp.#onSendGroupToChat,
            showMoneyReport: DHInventoryObserverApp.#onShowMoneyReport,
            sendMoneyToChat: DHInventoryObserverApp.#onSendMoneyToChat,
            editGroup: DHInventoryObserverApp.#onEditGroup,
            deleteGroup: DHInventoryObserverApp.#onDeleteGroup,
            mergeSelectedGroups: DHInventoryObserverApp.#onMergeSelectedGroups
        }
    };

    constructor(options = {}) {
        super(options);
        this._selectedGroupIds = new Set();
        this._itemFilter = "";
        this._hookIds = [];
        this._dragDrop = new foundry.applications.ux.DragDrop({
            dropSelector: ".dh-drop-zone",
            callbacks: {
                drop: this._onDrop.bind(this)
            }
        });
    }

    /* -------------------------------------------- */
    /* Data Gathering                               */
    /* -------------------------------------------- */

    _getSortedActors(actorIds) {
        return actorIds
            .map((id) => game.actors.get(id))
            .filter(Boolean)
            .sort((a, b) => a.name.localeCompare(b.name));
    }

    _getAllowedItemTypesSet() {
        return Array.isArray(CONFIG.includedItemTypes) && CONFIG.includedItemTypes.length > 0
            ? new Set(CONFIG.includedItemTypes)
            : null;
    }

    _getFilteredActorItems(actor) {
        const allowedTypes = this._getAllowedItemTypesSet();
        const items = [];
        for (const item of actor.items) {
            if (allowedTypes && !allowedTypes.has(item.type)) continue;
            items.push(item);
        }
        return items;
    }

    _buildViewData() {
        const state = getPersistedState();
        const actors = this._getSortedActors(state.actorIds);

        // Prune stale group selections
        const validGroupIds = new Set(state.groups.map((g) => g.id));
        for (const id of this._selectedGroupIds) {
            if (!validGroupIds.has(id)) this._selectedGroupIds.delete(id);
        }

        // Currency summary across tracked actors
        const activeDenoms = CONFIG.currency.enabled ? getActiveDenominations(actors) : [];
        const currencyTotals = {};
        for (const d of activeDenoms) currencyTotals[d.key] = 0;

        const actorCurrencies = actors.map((actor) => {
            const vals = getActorCurrency(actor);
            for (const d of activeDenoms) {
                currencyTotals[d.key] += vals[d.key] ?? 0;
            }
            return { actor, values: vals };
        });

        // Build matcherKey -> group lookup
        const matcherToGroup = new Map();
        for (const group of state.groups) {
            for (const m of group.matchers) {
                matcherToGroup.set(m.key, group);
            }
        }

        // Scan filtered items across tracked Actors
        const catalogMap = new Map();

        for (const actor of actors) {
            for (const item of this._getFilteredActorItems(actor)) {
                const matcher = buildItemMatcher(item);
                const qty = getItemQuantity(item);

                if (!catalogMap.has(matcher.key)) {
                    catalogMap.set(matcher.key, {
                        key: matcher.key,
                        type: matcher.type,
                        sampleName: matcher.sampleName,
                        totalQty: 0,
                        observedGroup: matcherToGroup.get(matcher.key) ?? null
                    });
                }

                catalogMap.get(matcher.key).totalQty += qty;
            }
        }

        const catalog = Array.from(catalogMap.values()).sort((a, b) =>
            a.sampleName.localeCompare(b.sampleName)
        );

        // Live totals for each observed group (using the same item type filter)
        const groupsWithCounts = state.groups.map((group) => {
            const matcherKeys = new Set(group.matchers.map((m) => m.key));
            let totalQty = 0;
            let stackCount = 0;

            for (const actor of actors) {
                for (const item of this._getFilteredActorItems(actor)) {
                    const m = buildItemMatcher(item);
                    if (matcherKeys.has(m.key)) {
                        totalQty += getItemQuantity(item);
                        stackCount += 1;
                    }
                }
            }

            return {
                ...group,
                totalQty,
                stackCount
            };
        });

        return {
            actors,
            activeDenoms,
            currencyTotals,
            actorCurrencies,
            catalog,
            groups: groupsWithCounts
        };
    }

    /* -------------------------------------------- */
    /* Rendering & Lifecycle                        */
    /* -------------------------------------------- */

    async _renderHTML(_context, _options) {
        ensureStylesInjected();
        const data = this._buildViewData();
        const filterLower = this._itemFilter.toLowerCase();

        const container = document.createElement("div");
        container.className = "dh-obs-root";
        container.innerHTML = `
      <!-- Top Drop Zone & Actor/Folder ID Input -->
      <div class="dh-obs-top dh-drop-zone">
        <div class="dh-input-row">
          <input
            type="text"
            class="dh-id-input"
            placeholder="Paste Actor IDs, Folder IDs, or UUIDs (comma/space separated) — or drag & drop Actors/Folders here..."
          />
          <button type="button" data-action="addFromInput">
            <i class="fa-solid fa-plus"></i> Add
          </button>
        </div>

        <div class="dh-actor-chips">
          ${data.actors.length === 0
                ? `<span class="dh-muted">No actors tracked yet. Drag & drop Actors or a Folder here, or paste IDs above.</span>`
                : data.actors
                    .map(
                        (a) => `
                  <span class="dh-actor-chip" title="ID: ${escapeHtml(a.id)}">
                    <img src="${escapeHtml(a.img)}" alt="" />
                    <span>${escapeHtml(a.name)}</span>
                    <button
                      type="button"
                      class="dh-icon-btn"
                      data-action="removeActor"
                      data-actor-id="${escapeHtml(a.id)}"
                      title="Remove ${escapeHtml(a.name)}"
                    >
                      <i class="fa-solid fa-trash"></i>
                    </button>
                  </span>
                `
                    )
                    .join("")
            }
        </div>
      </div>

      <!-- Party Money Summary Bar -->
      ${CONFIG.currency.enabled
                ? `
        <div class="dh-money-bar">
          <div class="dh-money-totals">
            <span style="font-weight: bold;"><i class="fa-solid fa-coins"></i> Party Wealth:</span>
            ${data.activeDenoms
                    .map(
                        (d) => `
              <span class="dh-money-pill">
                <span>${data.currencyTotals[d.key] ?? 0}</span>
                <span style="opacity: 0.85; font-weight: normal;">${escapeHtml(d.label)}</span>
              </span>
            `
                    )
                    .join("")}
          </div>
          <div style="display: flex; gap: 6px; align-items: center;">
            <button type="button" data-action="showMoneyReport" ${data.actors.length === 0 ? "disabled" : ""}>
              <i class="fa-solid fa-table-list"></i> Breakdown
            </button>
            <button type="button" data-action="sendMoneyToChat" ${data.actors.length === 0 ? "disabled" : ""}>
              <i class="fa-solid fa-comment-dots"></i> Chat
            </button>
          </div>
        </div>
      `
                : ""
            }

      <!-- Main Two-Column Workspace -->
      <div class="dh-obs-columns">
        <!-- Left: Available Items across Tracked Actors -->
        <div class="dh-panel">
          <div class="dh-panel-header">
            <span><i class="fa-solid fa-boxes-stacked"></i> Party Items (${data.catalog.length})</span>
          </div>
          <div class="dh-panel-subbar">
            <input
              type="text"
              class="dh-item-filter"
              value="${escapeHtml(this._itemFilter)}"
              placeholder="Filter items by name or type..."
              style="width: 100%;"
            />
          </div>
          <div class="dh-panel-list dh-catalog-list">
            ${data.catalog.length === 0
                ? `<div class="dh-muted">No items found on tracked actors.</div>`
                : data.catalog
                    .map((item) => {
                        const isObserved = Boolean(item.observedGroup);
                        const matchesFilter =
                            !filterLower ||
                            item.sampleName.toLowerCase().includes(filterLower) ||
                            item.type.toLowerCase().includes(filterLower);
                        const groupNote =
                            item.observedGroup && item.observedGroup.matchers.length > 1
                                ? ` <span class="dh-badge" title="Grouped under ${escapeHtml(item.observedGroup.label)}">in: ${escapeHtml(item.observedGroup.label)}</span>`
                                : "";
                        return `
                        <label
                          class="dh-row dh-catalog-row"
                          data-search-text="${escapeHtml(`${item.sampleName} ${item.type}`.toLowerCase())}"
                          style="cursor: pointer; ${matchesFilter ? "" : "display: none;"}"
                        >
                          <div class="dh-row-main">
                            <input
                              type="checkbox"
                              data-action="toggleObserveItem"
                              data-matcher-key="${escapeHtml(item.key)}"
                              data-item-type="${escapeHtml(item.type)}"
                              data-sample-name="${escapeHtml(item.sampleName)}"
                              ${isObserved ? "checked" : ""}
                            />
                            <span class="dh-truncate" title="${escapeHtml(item.sampleName)}">${escapeHtml(item.sampleName)}</span>
                            ${groupNote}
                          </div>
                          <span class="dh-badge">${escapeHtml(item.type)}</span>
                        </label>
                      `;
                    })
                    .join("")
            }
            <div class="dh-muted dh-filter-empty" style="display: none;">No matching items found.</div>
          </div>
        </div>

        <!-- Right: Observed Items & Merged Groups -->
        <div class="dh-panel">
          <div class="dh-panel-header">
            <span><i class="fa-solid fa-eye"></i> Observed Items & Groups (${data.groups.length})</span>
            <button
              type="button"
              class="dh-merge-btn"
              data-action="mergeSelectedGroups"
              ${this._selectedGroupIds.size < 2 ? "disabled" : ""}
              title="Select 2 or more observed entries below to merge them into one counted group"
            >
              <i class="fa-solid fa-object-group"></i> Merge Selected (${this._selectedGroupIds.size})
            </button>
          </div>
          <div class="dh-panel-subbar">
            <span style="font-size: 11px; opacity: 0.8;">
              Click a name for breakdown, or <i class="fa-solid fa-comment-dots"></i> to post to chat.
            </span>
          </div>
          <div class="dh-panel-list">
            ${data.groups.length === 0
                ? `<div class="dh-muted">Check items on the left to start observing them.</div>`
                : data.groups
                    .map((g) => {
                        const checked = this._selectedGroupIds.has(g.id) ? "checked" : "";
                        const subCount =
                            g.matchers.length > 1
                                ? `<span class="dh-badge" title="${g.matchers.map((m) => escapeHtml(m.sampleName)).join(", ")}">${g.matchers.length} kinds</span>`
                                : "";
                        return `
                        <div class="dh-row">
                          <div class="dh-row-main">
                            <input
                              type="checkbox"
                              class="dh-group-select"
                              data-group-id="${escapeHtml(g.id)}"
                              ${checked}
                              title="Select for merging"
                            />
                            <a
                              class="dh-group-link dh-truncate"
                              data-action="showGroupReport"
                              data-group-id="${escapeHtml(g.id)}"
                              title="Click for detailed breakdown"
                            >
                              ${escapeHtml(g.label)}
                            </a>
                            ${subCount}
                          </div>
                          <div style="display: flex; align-items: center; gap: 3px; flex-shrink: 0;">
                            <span class="dh-badge" title="Total quantity across party">Total: ${g.totalQty}</span>
                            <button
                              type="button"
                              class="dh-icon-btn"
                              data-action="sendGroupToChat"
                              data-group-id="${escapeHtml(g.id)}"
                              title="Post polished report to Chat"
                            >
                              <i class="fa-solid fa-comment-dots"></i>
                            </button>
                            <button
                              type="button"
                              class="dh-icon-btn"
                              data-action="editGroup"
                              data-group-id="${escapeHtml(g.id)}"
                              title="Rename or edit grouped items"
                            >
                              <i class="fa-solid fa-pen-to-square"></i>
                            </button>
                            <button
                              type="button"
                              class="dh-icon-btn"
                              data-action="deleteGroup"
                              data-group-id="${escapeHtml(g.id)}"
                              title="Stop observing"
                            >
                              <i class="fa-solid fa-xmark"></i>
                            </button>
                          </div>
                        </div>
                      `;
                    })
                    .join("")
            }
          </div>
        </div>
      </div>
    `;

        return container;
    }

    _replaceHTML(result, content, _options) {
        content.replaceChildren(result);
    }

    _onFirstRender(_context, _options) {
        // Bind DragDrop once on the persistent outer ApplicationV2 element
        this._dragDrop.bind(this.element);

        // Subscribe to live Actor and Item updates so counts stay accurate in real time
        const onActorChange = (actor) => {
            const { actorIds } = getPersistedState();
            if (actorIds.includes(actor.id)) this.render();
        };
        const onItemChange = (item) => {
            const parentActor = item.parent;
            if (!parentActor || parentActor.documentName !== "Actor") return;
            const { actorIds } = getPersistedState();
            if (actorIds.includes(parentActor.id)) this.render();
        };

        this._hookIds = [
            ["updateActor", Hooks.on("updateActor", onActorChange)],
            ["deleteActor", Hooks.on("deleteActor", onActorChange)],
            ["createItem", Hooks.on("createItem", onItemChange)],
            ["updateItem", Hooks.on("updateItem", onItemChange)],
            ["deleteItem", Hooks.on("deleteItem", onItemChange)]
        ];
    }

    _onRender(_context, _options) {
        const dropZone = this.element.querySelector(".dh-drop-zone");
        if (dropZone) {
            dropZone.addEventListener("dragenter", () => dropZone.classList.add("drag-hover"));
            dropZone.addEventListener("dragleave", () => dropZone.classList.remove("drag-hover"));
            dropZone.addEventListener("drop", () => dropZone.classList.remove("drag-hover"));
        }

        const idInput = this.element.querySelector(".dh-id-input");
        idInput?.addEventListener("keydown", (ev) => {
            if (ev.key === "Enter") {
                ev.preventDefault();
                DHInventoryObserverApp.#onAddFromInput.call(this, ev, ev.currentTarget);
            }
        });

        const filterInput = this.element.querySelector(".dh-item-filter");
        const applyCatalogFilter = () => {
            const term = this._itemFilter.toLowerCase();
            const rows = this.element.querySelectorAll(".dh-catalog-row");
            let visibleCount = 0;

            for (const row of rows) {
                const haystack = row.dataset.searchText ?? "";
                const show = !term || haystack.includes(term);
                row.style.display = show ? "" : "none";
                if (show) visibleCount += 1;
            }

            const emptyNote = this.element.querySelector(".dh-filter-empty");
            if (emptyNote) {
                emptyNote.style.display = rows.length > 0 && visibleCount === 0 ? "" : "none";
            }
        };

        filterInput?.addEventListener("input", (ev) => {
            this._itemFilter = ev.currentTarget.value;
            applyCatalogFilter();
        });
        applyCatalogFilter();

        for (const cb of this.element.querySelectorAll(".dh-group-select")) {
            cb.addEventListener("change", (ev) => {
                const gid = ev.currentTarget.dataset.groupId;
                if (ev.currentTarget.checked) this._selectedGroupIds.add(gid);
                else this._selectedGroupIds.delete(gid);

                const mergeBtn = this.element.querySelector(".dh-merge-btn");
                if (mergeBtn) {
                    mergeBtn.disabled = this._selectedGroupIds.size < 2;
                    mergeBtn.innerHTML = `<i class="fa-solid fa-object-group"></i> Merge Selected (${this._selectedGroupIds.size})`;
                }
            });
        }
    }

    async _onClose(options) {
        for (const [hookName, id] of this._hookIds) {
            Hooks.off(hookName, id);
        }
        this._hookIds = [];
        return super._onClose(options);
    }

    /* -------------------------------------------- */
    /* Actor / Folder Import Logic                  */
    /* -------------------------------------------- */

    async _ingestTokens(rawTokens) {
        const state = getPersistedState();
        const existingSet = new Set(state.actorIds);
        const candidateActors = new Map();
        const unresolved = [];

        const collectFolderActors = (folder) => {
            for (const actor of folder.contents ?? []) {
                if (actor.documentName === "Actor") candidateActors.set(actor.id, actor);
            }
            for (const childFolder of folder.children ?? []) {
                const f = childFolder.folder ?? childFolder;
                if (f) collectFolderActors(f);
            }
        };

        for (const token of rawTokens) {
            const clean = token.trim();
            if (!clean) continue;

            let doc = null;
            if (clean.includes(".")) {
                doc = await fromUuid(clean).catch(() => null);
            } else {
                doc = game.actors.get(clean) ?? game.folders.get(clean) ?? null;
            }

            if (!doc) {
                unresolved.push(clean);
                continue;
            }

            if (doc.documentName === "Actor") {
                candidateActors.set(doc.id, doc);
            } else if (doc.documentName === "Folder" && doc.type === "Actor") {
                collectFolderActors(doc);
            } else {
                unresolved.push(clean);
            }
        }

        const newActors = Array.from(candidateActors.values()).filter(
            (a) => !existingSet.has(a.id)
        );

        if (unresolved.length > 0) {
            ui.notifications.warn(
                `Could not resolve ${unresolved.length} ID(s): ${unresolved.join(", ")}`
            );
        }

        if (newActors.length === 0) {
            if (unresolved.length === 0) {
                ui.notifications.info("No new actors to add (already in list or folder empty).");
            }
            return;
        }

        if (newActors.length > CONFIG.bulkAddConfirmThreshold) {
            const confirmed = await DialogV2.confirm({
                window: { title: "Confirm Bulk Actor Import" },
                content: `<p>You are about to add <strong>${newActors.length}</strong> actors to the tracked list (threshold: ${CONFIG.bulkAddConfirmThreshold}).</p><p>Do you want to proceed?</p>`,
                rejectClose: false,
                modal: true
            });
            if (!confirmed) return;
        }

        for (const actor of newActors) {
            state.actorIds.push(actor.id);
        }

        await savePersistedState(state);
        this.render({ force: true });
    }

    async _onDrop(event) {
        const data = foundry.applications.ux.TextEditor.getDragEventData(event);
        if (!data) return;

        if (data.type === "Actor" || data.type === "Folder") {
            const ref = data.uuid ?? data.id;
            if (ref) await this._ingestTokens([ref]);
        } else {
            ui.notifications.warn("Only Actors or Actor Folders can be dropped here.");
        }
    }

    /* -------------------------------------------- */
    /* Report Data Builders                         */
    /* -------------------------------------------- */

    _buildGroupBreakdown(group, includedActorIds = null) {
        const state = getPersistedState();
        const matcherKeys = new Set(group.matchers.map((m) => m.key));
        const filterSet = includedActorIds ? new Set(includedActorIds) : null;
        const actors = this._getSortedActors(state.actorIds).filter(
            (a) => !filterSet || filterSet.has(a.id)
        );

        let grandTotalQty = 0;
        let grandTotalStacks = 0;

        const kindTotalsMap = new Map();
        for (const m of group.matchers) {
            kindTotalsMap.set(m.key, { label: m.sampleName, qty: 0 });
        }

        const perActor = actors.map((actor) => {
            let actorQty = 0;
            let actorStacks = 0;
            const matchedDetails = [];

            for (const item of this._getFilteredActorItems(actor)) {
                const m = buildItemMatcher(item);
                if (matcherKeys.has(m.key)) {
                    const qty = getItemQuantity(item);
                    actorQty += qty;
                    actorStacks += 1;
                    matchedDetails.push(qty > 1 ? `${item.name} (×${qty})` : item.name);

                    const kindEntry = kindTotalsMap.get(m.key);
                    if (kindEntry) kindEntry.qty += qty;
                }
            }

            grandTotalQty += actorQty;
            grandTotalStacks += actorStacks;

            return {
                actor,
                stacks: actorStacks,
                qty: actorQty,
                details: matchedDetails
            };
        });

        const totalKindDetails = Array.from(kindTotalsMap.values()).map(
            (k) => `${k.label} (×${k.qty})`
        );

        return { actors, perActor, grandTotalQty, grandTotalStacks, totalKindDetails };
    }

    async _postGroupToChat(group, includedActorIds = null) {
        const { actors, perActor, grandTotalQty, totalKindDetails } = this._buildGroupBreakdown(
            group,
            includedActorIds
        );

        if (actors.length === 0) {
            ui.notifications.warn("No characters selected to include in the chat report.");
            return;
        }

        const whisperChoice = await promptWhisperRecipients(`Post "${group.label}" to Chat`);
        if (!whisperChoice) return;

        const whisper = resolveWhisperIds(whisperChoice, actors);

        const rows = perActor.map((entry) => {
            const detailText =
                entry.details.length > 0
                    ? `<span style="color:#b8b0a4; font-size:11px;">${escapeHtml(entry.details.join(", "))}</span>`
                    : `<span style="opacity:0.4;">—</span>`;

            const qtyBadge =
                entry.qty > 0
                    ? `<strong style="color:#f5e6c8;">${entry.qty}</strong>`
                    : `<span style="opacity:0.45;">0</span>`;

            return [
                renderActorThumbnail(entry.actor),
                detailText,
                qtyBadge
            ];
        });

        const totalKindsHtml =
            totalKindDetails.length > 0
                ? `<span style="color:#d8c39e; font-size:11px; font-weight:normal;">${escapeHtml(totalKindDetails.join(", "))}</span>`
                : `<span style="opacity:0.4;">—</span>`;

        const subtitle =
            group.matchers.length > 1
                ? `Includes: ${group.matchers.map((m) => escapeHtml(m.sampleName)).join(" • ")}`
                : `Item type: ${escapeHtml(group.matchers[0]?.type ?? "item")}`;

        const html = buildPolishedChatCard({
            title: group.label,
            subtitle,
            badgeText: `Party Total: ${grandTotalQty}`,
            columns: [
                CONFIG.chatReport.characterColumnLabel,
                CONFIG.chatReport.heldItemsColumnLabel,
                CONFIG.chatReport.quantityColumnLabel
            ],
            rows,
            footerRow: [
                escapeHtml(CONFIG.chatReport.totalRowLabel),
                totalKindsHtml,
                String(grandTotalQty)
            ]
        });

        await ChatMessage.create({
            content: html,
            whisper,
            speaker: { alias: "Party Inventory" }
        });
    }

    /* -------------------------------------------- */
    /* Action Handlers                              */
    /* -------------------------------------------- */

    static async #onAddFromInput(_event, _target) {
        const input = this.element.querySelector(".dh-id-input");
        const raw = input?.value ?? "";
        if (!raw.trim()) return;

        const tokens = raw.split(/[\s,;]+/).filter(Boolean);
        input.value = "";
        await this._ingestTokens(tokens);
    }

    static async #onRemoveActor(_event, target) {
        const actorId = target.dataset.actorId;
        const actor = game.actors.get(actorId);
        const name = actor?.name ?? actorId;

        const confirmed = await DialogV2.confirm({
            window: { title: "Remove Actor" },
            content: `<p>Remove <strong>${escapeHtml(name)}</strong> from the tracked list?</p>`,
            rejectClose: false,
            modal: true
        });
        if (!confirmed) return;

        const state = getPersistedState();
        state.actorIds = state.actorIds.filter((id) => id !== actorId);
        await savePersistedState(state);
        this.render({ force: true });
    }

    static async #onToggleObserveItem(_event, target) {
        const key = target.dataset.matcherKey;
        const type = target.dataset.itemType;
        const sampleName = target.dataset.sampleName;
        const isChecked = target.checked;

        const state = getPersistedState();

        if (isChecked) {
            const alreadyExists = state.groups.some((g) =>
                g.matchers.some((m) => m.key === key)
            );
            if (!alreadyExists) {
                state.groups.push({
                    id: foundry.utils.randomID(),
                    label: sampleName,
                    matchers: [{ key, type, sampleName }]
                });
            }
        } else {
            for (const group of state.groups) {
                group.matchers = group.matchers.filter((m) => m.key !== key);
            }
            state.groups = state.groups.filter((g) => g.matchers.length > 0);
        }

        await savePersistedState(state);
        this.render({ force: true });
    }

    static async #onShowGroupReport(_event, target) {
        const groupId = target.dataset.groupId;
        const state = getPersistedState();
        const group = state.groups.find((g) => g.id === groupId);
        if (!group) return;

        const { perActor } = this._buildGroupBreakdown(group);
        const onlineIds = perActor
            .filter((entry) => isActorOwnerOnline(entry.actor))
            .map((entry) => entry.actor.id);

        // Fallback to all actors if none have an online player owner (e.g. GM prep or offline session)
        const selectedIds = new Set(
            onlineIds.length > 0 ? onlineIds : perActor.map((entry) => entry.actor.id)
        );

        const rowsHtml = perActor
            .map((entry) => {
                const isChecked = selectedIds.has(entry.actor.id);
                const hasOnlineOwner = isActorOwnerOnline(entry.actor);
                const onlineDot = hasOnlineOwner
                    ? `<span title="Owning player is online" style="display:inline-block; width:7px; height:7px; border-radius:50%; background:#43b581; margin-left:4px;"></span>`
                    : `<span title="Owning player is offline or GM-only" style="display:inline-block; width:7px; height:7px; border-radius:50%; background:#747f8d; opacity:0.5; margin-left:4px;"></span>`;
                const breakdown =
                    entry.details.length > 0
                        ? escapeHtml(entry.details.join(", "))
                        : `<span style="opacity:0.5;">—</span>`;

                return `
          <tr data-actor-row="${escapeHtml(entry.actor.id)}" style="${isChecked ? "" : "opacity: 0.55;"}">
            <td style="text-align: center; width: 28px;">
              <input
                type="checkbox"
                class="dh-report-actor-cb"
                value="${escapeHtml(entry.actor.id)}"
                ${isChecked ? "checked" : ""}
                title="Include ${escapeHtml(entry.actor.name)} in chat report"
              />
            </td>
            <td><strong>${escapeHtml(entry.actor.name)}</strong>${onlineDot}</td>
            <td style="text-align: center;">${entry.stacks}</td>
            <td style="text-align: center;"><strong>${entry.qty}</strong></td>
            <td>${breakdown}</td>
          </tr>
        `;
            })
            .join("");

        const matchedKindsList = group.matchers
            .map((m) => `${escapeHtml(m.sampleName)} <em>(${escapeHtml(m.type)})</em>`)
            .join(", ");

        const allInitiallyChecked = perActor.length > 0 && selectedIds.size === perActor.length;

        const content = `
      <div style="display: flex; flex-direction: column; gap: 8px;">
        <div style="font-size: 12px; opacity: 0.85;">
          <strong>Included item kinds:</strong> ${matchedKindsList}
        </div>
        <div style="font-size: 11px; opacity: 0.75;">
          Characters with an online player are checked by default (or all if none are online).
        </div>
        <table style="width: 100%; border-collapse: collapse;">
          <thead>
            <tr>
              <th style="text-align: center; width: 28px;">
                <input
                  type="checkbox"
                  class="dh-report-select-all"
                  ${allInitiallyChecked ? "checked" : ""}
                  title="Select / deselect all characters"
                />
              </th>
              <th style="text-align: left;">${escapeHtml(CONFIG.chatReport.characterColumnLabel)}</th>
              <th style="text-align: center;">Entries</th>
              <th style="text-align: center;">${escapeHtml(CONFIG.chatReport.quantityColumnLabel)}</th>
              <th style="text-align: left;">${escapeHtml(CONFIG.chatReport.heldItemsColumnLabel)}</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml || `<tr><td colspan="5">No tracked characters.</td></tr>`}
          </tbody>
          <tfoot>
            <tr style="border-top: 2px solid rgba(255,255,255,0.2);">
              <td></td>
              <td><strong>${escapeHtml(CONFIG.chatReport.totalRowLabel)}</strong></td>
              <td style="text-align: center;"><strong class="dh-report-total-stacks">0</strong></td>
              <td style="text-align: center;"><strong class="dh-report-total-qty">0</strong></td>
              <td class="dh-report-total-kinds"></td>
            </tr>
          </tfoot>
        </table>
      </div>
    `;

        const action = await DialogV2.wait({
            window: {
                title: `Inventory Report: ${group.label}`,
                icon: "fa-solid fa-clipboard-list"
            },
            position: { width: 560 },
            content,
            render: (_event, dialog) => {
                const el = dialog.element;
                const selectAllCb = el.querySelector(".dh-report-select-all");
                const actorCbs = Array.from(el.querySelectorAll(".dh-report-actor-cb"));
                const stacksCell = el.querySelector(".dh-report-total-stacks");
                const qtyCell = el.querySelector(".dh-report-total-qty");
                const kindsCell = el.querySelector(".dh-report-total-kinds");

                const syncTotals = () => {
                    selectedIds.clear();
                    for (const cb of actorCbs) {
                        const row = el.querySelector(`tr[data-actor-row="${CSS.escape(cb.value)}"]`);
                        if (cb.checked) {
                            selectedIds.add(cb.value);
                            if (row) row.style.opacity = "1";
                        } else if (row) {
                            row.style.opacity = "0.55";
                        }
                    }

                    if (selectAllCb) {
                        selectAllCb.checked = actorCbs.length > 0 && selectedIds.size === actorCbs.length;
                        selectAllCb.indeterminate =
                            selectedIds.size > 0 && selectedIds.size < actorCbs.length;
                    }

                    const { grandTotalStacks, grandTotalQty, totalKindDetails } =
                        this._buildGroupBreakdown(group, selectedIds);
                    if (stacksCell) stacksCell.textContent = String(grandTotalStacks);
                    if (qtyCell) qtyCell.textContent = String(grandTotalQty);
                    if (kindsCell) kindsCell.textContent = totalKindDetails.join(", ");
                };

                selectAllCb?.addEventListener("change", () => {
                    for (const cb of actorCbs) cb.checked = selectAllCb.checked;
                    syncTotals();
                });

                for (const cb of actorCbs) {
                    cb.addEventListener("change", syncTotals);
                }

                syncTotals();
            },
            buttons: [
                {
                    action: "chat",
                    label: "Send to Chat",
                    icon: "fa-solid fa-comment-dots"
                },
                {
                    action: "close",
                    label: "Close",
                    icon: "fa-solid fa-check",
                    default: true
                }
            ],
            rejectClose: false
        });

        if (action === "chat") {
            await this._postGroupToChat(group, Array.from(selectedIds));
        }
    }

    static async #onSendGroupToChat(_event, target) {
        const groupId = target.dataset.groupId;
        const state = getPersistedState();
        const group = state.groups.find((g) => g.id === groupId);
        if (!group) return;

        await this._postGroupToChat(group);
    }

    static async #onShowMoneyReport(_event, _target) {
        const data = this._buildViewData();
        if (data.actors.length === 0) return;

        const headerCols = data.activeDenoms
            .map((d) => `<th style="text-align: right;">${escapeHtml(d.label)}</th>`)
            .join("");

        const bodyRows = data.actorCurrencies
            .map(
                (entry) => `
        <tr>
          <td><strong>${escapeHtml(entry.actor.name)}</strong></td>
          ${data.activeDenoms
                        .map((d) => `<td style="text-align: right;">${entry.values[d.key] ?? 0}</td>`)
                        .join("")}
        </tr>
      `
            )
            .join("");

        const footerCols = data.activeDenoms
            .map((d) => `<td style="text-align: right;"><strong>${data.currencyTotals[d.key] ?? 0}</strong></td>`)
            .join("");

        const content = `
      <table style="width: 100%; border-collapse: collapse;">
        <thead>
          <tr>
            <th style="text-align: left;">${escapeHtml(CONFIG.chatReport.characterColumnLabel)}</th>
            ${headerCols}
          </tr>
        </thead>
        <tbody>${bodyRows}</tbody>
        <tfoot>
          <tr style="border-top: 2px solid rgba(255,255,255,0.2);">
            <td><strong>${escapeHtml(CONFIG.chatReport.totalRowLabel)}</strong></td>
            ${footerCols}
          </tr>
        </tfoot>
      </table>
    `;

        const action = await DialogV2.wait({
            window: {
                title: "Party Wealth Breakdown",
                icon: "fa-solid fa-coins"
            },
            position: { width: 460 },
            content,
            buttons: [
                {
                    action: "chat",
                    label: "Send to Chat",
                    icon: "fa-solid fa-comment-dots"
                },
                {
                    action: "close",
                    label: "Close",
                    icon: "fa-solid fa-check",
                    default: true
                }
            ],
            rejectClose: false
        });

        if (action === "chat") {
            await DHInventoryObserverApp.#onSendMoneyToChat.call(this);
        }
    }

    static async #onSendMoneyToChat(_event, _target) {
        const data = this._buildViewData();
        if (data.actors.length === 0) return;

        const whisperChoice = await promptWhisperRecipients("Post Party Wealth to Chat");
        if (!whisperChoice) return;

        const whisper = resolveWhisperIds(whisperChoice, data.actors);

        const columns = [
            CONFIG.chatReport.characterColumnLabel,
            ...data.activeDenoms.map((d) => d.label)
        ];
        const rows = data.actorCurrencies.map((entry) => [
            renderActorThumbnail(entry.actor),
            ...data.activeDenoms.map((d) => String(entry.values[d.key] ?? 0))
        ]);
        const footerRow = [
            escapeHtml(CONFIG.chatReport.totalRowLabel),
            ...data.activeDenoms.map((d) => String(data.currencyTotals[d.key] ?? 0))
        ];

        const summaryBadge = data.activeDenoms
            .filter((d) => (data.currencyTotals[d.key] ?? 0) > 0)
            .map((d) => `${data.currencyTotals[d.key]} ${d.label}`)
            .join(" • ");

        const html = buildPolishedChatCard({
            title: "Party Wealth",
            subtitle: `Tracked across ${data.actors.length} character${data.actors.length === 1 ? "" : "s"}`,
            badgeText: summaryBadge || "0 Wealth",
            columns,
            rows,
            footerRow
        });

        await ChatMessage.create({
            content: html,
            whisper,
            speaker: { alias: "Party Treasury" }
        });
    }

    static async #onMergeSelectedGroups(_event, _target) {
        if (this._selectedGroupIds.size < 2) return;

        const state = getPersistedState();
        const toMerge = state.groups.filter((g) => this._selectedGroupIds.has(g.id));
        if (toMerge.length < 2) return;

        const defaultName = toMerge[0].label;
        const combinedMatchers = [];
        const seenKeys = new Set();

        for (const g of toMerge) {
            for (const m of g.matchers) {
                if (!seenKeys.has(m.key)) {
                    seenKeys.add(m.key);
                    combinedMatchers.push(m);
                }
            }
        }

        const result = await DialogV2.prompt({
            window: { title: "Merge Observed Items into Group" },
            content: `
        <div class="form-group">
          <label>Group Name</label>
          <input type="text" name="groupLabel" value="${escapeHtml(defaultName)}" autofocus />
        </div>
        <p style="font-size: 12px; opacity: 0.85;">
          Merging ${toMerge.length} entries (${combinedMatchers.map((m) => escapeHtml(m.sampleName)).join(", ")}).
        </p>
      `,
            ok: {
                label: "Merge",
                icon: "fa-solid fa-object-group",
                callback: (_ev, button) => button.form.elements.groupLabel.value.trim()
            },
            rejectClose: false
        });

        if (!result) return;

        const mergedGroup = {
            id: foundry.utils.randomID(),
            label: result,
            matchers: combinedMatchers
        };

        const mergedSet = new Set(toMerge.map((g) => g.id));
        state.groups = state.groups.filter((g) => !mergedSet.has(g.id));
        state.groups.push(mergedGroup);

        this._selectedGroupIds.clear();
        await savePersistedState(state);
        this.render({ force: true });
    }

    static async #onEditGroup(_event, target) {
        const groupId = target.dataset.groupId;
        const state = getPersistedState();
        const group = state.groups.find((g) => g.id === groupId);
        if (!group) return;

        const matcherCheckboxes = group.matchers
            .map(
                (m) => `
        <label style="display: flex; align-items: center; gap: 6px; margin: 4px 0;">
          <input type="checkbox" name="keepMatcher" value="${escapeHtml(m.key)}" checked />
          <span>${escapeHtml(m.sampleName)} <em>(${escapeHtml(m.type)})</em></span>
        </label>
      `
            )
            .join("");

        const edited = await DialogV2.prompt({
            window: { title: `Edit Group: ${group.label}` },
            content: `
        <div style="display: flex; flex-direction: column; gap: 10px;">
          <div class="form-group">
            <label>Group Name</label>
            <input type="text" name="groupLabel" value="${escapeHtml(group.label)}" />
          </div>
          <div>
            <label style="font-weight: bold;">Included Item Kinds (uncheck to split out):</label>
            <div style="max-height: 180px; overflow-y: auto; padding: 4px; border: 1px solid rgba(255,255,255,0.15); border-radius: 4px;">
              ${matcherCheckboxes}
            </div>
          </div>
        </div>
      `,
            ok: {
                label: "Save Changes",
                icon: "fa-solid fa-floppy-disk",
                callback: (_ev, button) => {
                    const form = button.form;
                    const label = form.elements.groupLabel.value.trim();
                    const checkedBoxes = form.querySelectorAll('input[name="keepMatcher"]:checked');
                    const keptKeys = new Set(Array.from(checkedBoxes).map((cb) => cb.value));
                    return { label, keptKeys };
                }
            },
            rejectClose: false
        });

        if (!edited) return;

        if (edited.label) group.label = edited.label;

        const removedMatchers = group.matchers.filter((m) => !edited.keptKeys.has(m.key));
        group.matchers = group.matchers.filter((m) => edited.keptKeys.has(m.key));

        for (const m of removedMatchers) {
            state.groups.push({
                id: foundry.utils.randomID(),
                label: m.sampleName,
                matchers: [m]
            });
        }

        state.groups = state.groups.filter((g) => g.matchers.length > 0);

        await savePersistedState(state);
        this.render({ force: true });
    }

    static async #onDeleteGroup(_event, target) {
        const groupId = target.dataset.groupId;
        const state = getPersistedState();
        const group = state.groups.find((g) => g.id === groupId);
        if (!group) return;

        const confirmed = await DialogV2.confirm({
            window: { title: "Stop Observing" },
            content: `<p>Stop observing <strong>${escapeHtml(group.label)}</strong>?</p>`,
            rejectClose: false,
            modal: true
        });
        if (!confirmed) return;

        state.groups = state.groups.filter((g) => g.id !== groupId);
        this._selectedGroupIds.delete(groupId);
        await savePersistedState(state);
        this.render({ force: true });
    }
}

// ---------------------------------------------------------------------------
// Launch Singleton Window
// ---------------------------------------------------------------------------

const existingApp = foundry.applications.instances.get(CONFIG.windowId);
if (existingApp) {
    existingApp.render({ force: true });
} else {
    new DHInventoryObserverApp().render({ force: true });
}