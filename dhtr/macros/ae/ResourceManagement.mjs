/**
 * Daggerheart Party Inventory Observer
 * Foundry VTT v14+ (ApplicationV2 + DialogV2)
 * 
 * suggested icon: 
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

    // Window UI defaults
    windowTitle: "Daggerheart Party Inventory Observer",
    windowId: "dh-party-inventory-observer",
    windowWidth: 820,
    windowHeight: 620
};

// ---------------------------------------------------------------------------
// Helpers: Persistence & Normalization
// ---------------------------------------------------------------------------

function getPersistedState() {
    const raw = game.user.getFlag(CONFIG.flagScope, CONFIG.flagKey);
    return {
        actorIds: Array.isArray(raw?.actorIds) ? [...raw.actorIds] : [],
        groups: Array.isArray(raw?.groups) ? foundry.utils.deepClone(raw.groups) : []
    };
}

async function savePersistedState(state) {
    await game.user.setFlag(CONFIG.flagScope, CONFIG.flagKey, {
        actorIds: [...new Set(state.actorIds)],
        groups: state.groups
    });
}

function normalizeItemName(name) {
    return String(name ?? "")
        .toLowerCase()
        .replace(/\s*[\(\[\{][^\)\]\}]*[\)\]\}]\s*/g, " ") // strip "(Equipped)", "[2]", etc.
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
        if (typeof val === "number" && !Number.isNaN(val)) return val;
    }
    return 1;
}

function escapeHtml(str) {
    return foundry.utils.escapeHTML(String(str ?? ""));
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
            editGroup: DHInventoryObserverApp.#onEditGroup,
            deleteGroup: DHInventoryObserverApp.#onDeleteGroup,
            mergeSelectedGroups: DHInventoryObserverApp.#onMergeSelectedGroups
        }
    };

    constructor(options = {}) {
        super(options);
        this._selectedGroupIds = new Set();
        this._itemFilter = "";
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

    _buildViewData() {
        const state = getPersistedState();

        // Resolve valid Actors from persisted actorIds
        const actors = [];
        const missingActorIds = [];
        for (const id of state.actorIds) {
            const actor = game.actors.get(id);
            if (actor) actors.push(actor);
            else missingActorIds.push(id);
        }

        // Build matcherKey -> group lookup
        const matcherToGroup = new Map();
        for (const group of state.groups) {
            for (const m of group.matchers) {
                matcherToGroup.set(m.key, group);
            }
        }

        // Scan all items across tracked Actors
        const catalogMap = new Map(); // key -> { key, type, sampleName, totalQty, holders: Map<actorName, qty>, observedGroup }
        const allowedTypes = Array.isArray(CONFIG.includedItemTypes) && CONFIG.includedItemTypes.length > 0
            ? new Set(CONFIG.includedItemTypes)
            : null;

        for (const actor of actors) {
            for (const item of actor.items) {
                if (allowedTypes && !allowedTypes.has(item.type)) continue;

                const matcher = buildItemMatcher(item);
                const qty = getItemQuantity(item);

                if (!catalogMap.has(matcher.key)) {
                    catalogMap.set(matcher.key, {
                        key: matcher.key,
                        type: matcher.type,
                        sampleName: matcher.sampleName,
                        totalQty: 0,
                        holders: new Map(),
                        observedGroup: matcherToGroup.get(matcher.key) ?? null
                    });
                }

                const entry = catalogMap.get(matcher.key);
                entry.totalQty += qty;
                entry.holders.set(actor.name, (entry.holders.get(actor.name) ?? 0) + qty);
            }
        }

        const catalog = Array.from(catalogMap.values()).sort((a, b) =>
            a.sampleName.localeCompare(b.sampleName)
        );

        // Calculate live totals for each observed group
        const groupsWithCounts = state.groups.map((group) => {
            const matcherKeys = new Set(group.matchers.map((m) => m.key));
            let totalQty = 0;
            let stackCount = 0;

            for (const actor of actors) {
                for (const item of actor.items) {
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
            missingActorIds,
            catalog,
            groups: groupsWithCounts
        };
    }

    /* -------------------------------------------- */
    /* Rendering                                    */
    /* -------------------------------------------- */

    async _renderHTML(_context, _options) {
        const data = this._buildViewData();
        const filterLower = this._itemFilter.toLowerCase();

        const filteredCatalog = filterLower
            ? data.catalog.filter(
                (c) =>
                    c.sampleName.toLowerCase().includes(filterLower) ||
                    c.type.toLowerCase().includes(filterLower)
            )
            : data.catalog;

        const container = document.createElement("div");
        container.className = "dh-obs-root";
        container.innerHTML = `
      <style>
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
        .dh-icon-btn {
          background: none;
          border: none;
          padding: 2px 4px;
          cursor: pointer;
          color: inherit;
          opacity: 0.75;
          line-height: 1;
        }
        .dh-icon-btn:hover {
          opacity: 1;
          color: #ff6400;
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
      </style>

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
          <div class="dh-panel-list">
            ${filteredCatalog.length === 0
                ? `<div class="dh-muted">No matching items found on tracked actors.</div>`
                : filteredCatalog
                    .map((item) => {
                        const isObserved = Boolean(item.observedGroup);
                        const groupNote =
                            item.observedGroup && item.observedGroup.matchers.length > 1
                                ? ` <span class="dh-badge" title="Grouped under ${escapeHtml(item.observedGroup.label)}">in: ${escapeHtml(item.observedGroup.label)}</span>`
                                : "";
                        return `
                        <label class="dh-row" style="cursor: pointer;">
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
          </div>
        </div>

        <!-- Right: Observed Items & Merged Groups -->
        <div class="dh-panel">
          <div class="dh-panel-header">
            <span><i class="fa-solid fa-eye"></i> Observed Items & Groups (${data.groups.length})</span>
            <button
              type="button"
              data-action="mergeSelectedGroups"
              ${this._selectedGroupIds.size < 2 ? "disabled" : ""}
              title="Select 2 or more observed entries below to merge them into one counted group"
            >
              <i class="fa-solid fa-object-group"></i> Merge Selected (${this._selectedGroupIds.size})
            </button>
          </div>
          <div class="dh-panel-subbar">
            <span style="font-size: 11px; opacity: 0.8;">
              Click an entry name to view per-player counts & quantities.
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
                          <div style="display: flex; align-items: center; gap: 4px; flex-shrink: 0;">
                            <span class="dh-badge" title="Total quantity across party">Total: ${g.totalQty}</span>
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

    _onRender(_context, _options) {
        // Bind Drag & Drop
        this._dragDrop.bind(this.element);

        const dropZone = this.element.querySelector(".dh-drop-zone");
        if (dropZone) {
            dropZone.addEventListener("dragenter", () => dropZone.classList.add("drag-hover"));
            dropZone.addEventListener("dragleave", () => dropZone.classList.remove("drag-hover"));
            dropZone.addEventListener("drop", () => dropZone.classList.remove("drag-hover"));
        }

        // Enter key in ID input triggers Add
        const idInput = this.element.querySelector(".dh-id-input");
        idInput?.addEventListener("keydown", (ev) => {
            if (ev.key === "Enter") {
                ev.preventDefault();
                DHInventoryObserverApp.#onAddFromInput.call(this, ev, ev.currentTarget);
            }
        });

        // Live item filter
        const filterInput = this.element.querySelector(".dh-item-filter");
        filterInput?.addEventListener("input", (ev) => {
            this._itemFilter = ev.currentTarget.value;
            const cursorPos = ev.currentTarget.selectionStart;
            this.render({ force: true }).then(() => {
                const nextInput = this.element.querySelector(".dh-item-filter");
                if (nextInput) {
                    nextInput.focus();
                    nextInput.setSelectionRange(cursorPos, cursorPos);
                }
            });
        });

        // Group selection checkboxes for merging
        for (const cb of this.element.querySelectorAll(".dh-group-select")) {
            cb.addEventListener("change", (ev) => {
                const gid = ev.currentTarget.dataset.groupId;
                if (ev.currentTarget.checked) this._selectedGroupIds.add(gid);
                else this._selectedGroupIds.delete(gid);
                this.render({ force: true });
            });
        }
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
            // Collect Actors directly in this folder (and subfolders if nested)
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

            // Support raw IDs ("abc1234567890123") or UUIDs ("Actor.abc...", "Folder.xyz...")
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

        // Confirmation popup if adding more than threshold (default > 10)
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
            // Only add if not already covered by an existing group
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
            // Remove this matcher from whichever group holds it; delete group if emptied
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

        const matcherKeys = new Set(group.matchers.map((m) => m.key));
        const actors = state.actorIds
            .map((id) => game.actors.get(id))
            .filter(Boolean);

        let grandTotalQty = 0;
        let grandTotalStacks = 0;

        const rowsHtml = actors
            .map((actor) => {
                let actorQty = 0;
                let actorStacks = 0;
                const matchedDetails = [];

                for (const item of actor.items) {
                    const m = buildItemMatcher(item);
                    if (matcherKeys.has(m.key)) {
                        const qty = getItemQuantity(item);
                        actorQty += qty;
                        actorStacks += 1;
                        matchedDetails.push(qty > 1 ? `${escapeHtml(item.name)} (×${qty})` : escapeHtml(item.name));
                    }
                }

                grandTotalQty += actorQty;
                grandTotalStacks += actorStacks;

                const breakdown =
                    matchedDetails.length > 0 ? matchedDetails.join(", ") : `<span style="opacity:0.5;">—</span>`;

                return `
          <tr>
            <td><strong>${escapeHtml(actor.name)}</strong></td>
            <td style="text-align: center;">${actorStacks}</td>
            <td style="text-align: center;"><strong>${actorQty}</strong></td>
            <td>${breakdown}</td>
          </tr>
        `;
            })
            .join("");

        const matchedKindsList = group.matchers
            .map((m) => `${escapeHtml(m.sampleName)} <em>(${escapeHtml(m.type)})</em>`)
            .join(", ");

        const content = `
      <div style="display: flex; flex-direction: column; gap: 8px;">
        <div style="font-size: 12px; opacity: 0.85;">
          <strong>Included item kinds:</strong> ${matchedKindsList}
        </div>
        <table style="width: 100%; border-collapse: collapse;">
          <thead>
            <tr>
              <th style="text-align: left;">Character</th>
              <th style="text-align: center;">Entries</th>
              <th style="text-align: center;">Total Qty</th>
              <th style="text-align: left;">Breakdown</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml || `<tr><td colspan="4">No tracked characters.</td></tr>`}
          </tbody>
          <tfoot>
            <tr style="border-top: 2px solid rgba(255,255,255,0.2);">
              <td><strong>Party Total</strong></td>
              <td style="text-align: center;"><strong>${grandTotalStacks}</strong></td>
              <td style="text-align: center;"><strong>${grandTotalQty}</strong></td>
              <td></td>
            </tr>
          </tfoot>
        </table>
      </div>
    `;

        await DialogV2.prompt({
            window: {
                title: `Inventory Report: ${group.label}`,
                icon: "fa-solid fa-clipboard-list"
            },
            position: { width: 540 },
            content,
            ok: { label: "Close", icon: "fa-solid fa-check" }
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

        // Replace merged entries with the single combined group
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

        // Any unchecked matchers get split back into standalone observed items
        const removedMatchers = group.matchers.filter((m) => !edited.keptKeys.has(m.key));
        group.matchers = group.matchers.filter((m) => edited.keptKeys.has(m.key));

        for (const m of removedMatchers) {
            state.groups.push({
                id: foundry.utils.randomID(),
                label: m.sampleName,
                matchers: [m]
            });
        }

        // If all matchers were unchecked, remove the empty group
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