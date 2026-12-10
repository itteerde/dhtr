/**
 * Character Communication Snippets (Foundry VTT v14)
 * Generic, configurable macro for storing, organizing, importing/exporting, and sending formatted IC snippets.
 */

const CONFIG = {
    storage: {
        flagScope: "world",
        flagKey: "characterSnippets",
        legacyMacroFlagKey: "punchlines",
        exportFilenamePrefix: "character-snippets"
    },
    window: {
        title: "Character Voice & Snippets",
        icon: "fa-solid fa-comments",
        width: 920,
        height: 740
    },
    labels: {
        speakingAs: "Speaking as:",
        savedToUser: "(Saved to {user})",
        allCategories: "All Categories",
        newCategoryOption: "+ New Category...",
        newCategoryPlaceholder: "New category name...",
        searchPlaceholder: "Filter...",
        categoryLabel: "Category:",
        titleLabel: "Title:",
        titlePlaceholder: "Short label shown in the list...",
        defaultCategory: "General",
        untitledFallback: "Untitled Entry",
        resetConfirmTitle: "Reset Your Snippets?",
        resetConfirmBody: "<p>Restore all default categories and entries for <strong>{user}</strong>? Your custom edits will be overwritten.</p>",
        importDialogTitle: "Import Snippets",
        importDialogBody: "<p>Found <strong>{count}</strong> snippet(s) across <strong>{categories}</strong> categor(y/ies).</p><p>How would you like to import them?</p>"
    },
    buttons: {
        talk: { label: "Speak", icon: "fa-solid fa-comment-dots" },
        update: { label: "Update", icon: "fa-solid fa-pen-to-square" },
        add: { label: "Save New", icon: "fa-solid fa-plus" },
        del: { title: "Delete selected", icon: "fa-solid fa-trash" },
        export: { label: "Export", title: "Download your snippets as a JSON file", icon: "fa-solid fa-file-export" },
        import: { label: "Import", title: "Import snippets from a JSON file", icon: "fa-solid fa-file-import" },
        importMerge: { label: "Merge (Keep Existing)", icon: "fa-solid fa-code-merge" },
        importReplace: { label: "Replace All", icon: "fa-solid fa-arrows-rotate" },
        reset: { label: "Reset", title: "Restore your personal list to defaults", icon: "fa-solid fa-rotate-left" },
        close: { label: "Close", icon: "fa-solid fa-xmark" }
    },
    icons: {
        dragGrip: "fa-solid fa-grip-vertical",
        miniDelete: "fa-solid fa-xmark"
    },
    tooltips: {
        dragGrip: "Drag to reorder or move category",
        miniDelete: "Delete entry"
    },
    notifications: {
        emptySpeak: "Nothing to send.",
        emptyContent: "Content cannot be empty.",
        missingCategory: "Enter a category name.",
        noSelection: "No entry selected.",
        updated: "Entry updated.",
        added: "Added \"{title}\" to \"{category}\".",
        deleted: "Entry deleted.",
        selectedDeleted: "Selected entry deleted.",
        restored: "Restored default snippets.",
        exported: "Exported snippets to {filename}.",
        importedMerged: "Merged {count} snippet(s) into your library.",
        importedReplaced: "Replaced library with {count} imported snippet(s).",
        importInvalid: "Invalid snippet JSON file: no valid categories or entries found.",
        importReadError: "Could not read or parse the selected JSON file."
    },
    defaults: {
        "Combat & Dramatic Callouts": [
            {
                title: "Battle Cry — Hold the Line",
                content: `<p><em>*Steps forward, weapon raised, voice carrying over the din*</em></p><blockquote style="border-left: 3px solid #b83227; padding-left: 8px; margin: 4px 0;"><strong>“Hold your ground! Not one step back until the last of us is clear!”</strong></blockquote>`
            },
            {
                title: "Tactical Warning — Flank Exposed",
                content: `<p><strong style="color: #c96a1b;">⚠ ALERT:</strong> <em>“Watch the left flank—they’re trying to cut off our retreat! Cover the doorway!”</em></p>`
            },
            {
                title: "Last Stand — Defiant Vow",
                content: `<p><em>*Wipes blood from their lip and offers a cold, steady smile*</em></p><p>“You brought enough blades to start a war, friend—let’s see if you brought enough to finish one.”</p>`
            }
        ],
        "Social, Intrigue & Negotiation": [
            {
                title: "Formal Proposal — Sealed Terms",
                content: `<div style="border: 1px solid rgba(150,130,90,0.5); background: rgba(150,130,90,0.08); padding: 8px; border-radius: 4px;"><p style="margin: 0 0 4px 0;"><strong>A Mutual Proposition</strong></p><p style="margin: 0;"><em>“Silence costs nothing, information costs coin, and betrayal costs everything. Which currency are we dealing in tonight?”</em></p></div>`
            },
            {
                title: "Subtle Whisper — Private Aside",
                content: `<p style="opacity: 0.85;"><em>*Leans in just close enough to be heard beneath the ambient noise*</em><br>“Smile and nod like I just told a bad joke—we’re being watched from the balcony.”</p>`
            },
            {
                title: "Quick Reference — Diplomatic Ledger",
                content: `<table style="width: 100%; border-collapse: collapse; font-size: 12px;"><thead><tr><th style="text-align: left; border-bottom: 1px solid currentColor; padding: 2px 4px;">Term</th><th style="text-align: left; border-bottom: 1px solid currentColor; padding: 2px 4px;">Condition</th></tr></thead><tbody><tr><td style="padding: 2px 4px;"><strong>Safe Passage</strong></td><td style="padding: 2px 4px;">Weapons sheathed until sundown</td></tr><tr><td style="padding: 2px 4px;"><strong>Payment</strong></td><td style="padding: 2px 4px;">Half upfront, half upon delivery</td></tr></tbody></table>`
            }
        ],
        "Atmospheric & Visual Handouts": [
            {
                title: "Framed Clue — Weathered Parchment",
                content: `<div style="border: 1px dashed #8a7356; padding: 8px; background: rgba(180, 155, 115, 0.12); font-family: Georgia, serif;"><p style="margin: 0 0 4px 0; text-transform: uppercase; letter-spacing: 1px; font-size: 11px;"><strong>Recovered Note</strong></p><p style="margin: 0;"><em>“Meet where the old bell tower casts its shadow at dusk. Come alone.”</em></p></div>`
            },
            {
                title: "Centered Scene Card — Dramatic Cue",
                content: `<div style="text-align: center; padding: 6px 0;"><hr><p style="margin: 4px 0; font-variant: small-caps; letter-spacing: 1.5px;"><strong>— A Sudden Silence Falls Over the Room —</strong></p><hr></div>`
            },
            {
                title: "Styled Image Frame — Sepia Portrait",
                content: `<figure style="margin: 0; text-align: center;"><img src="icons/svg/mystery-man.svg" alt="Character portrait" style="max-width: 140px; border: 2px solid #6e5a41; border-radius: 4px; filter: sepia(0.55) contrast(1.08);"><figcaption style="font-size: 11px; opacity: 0.8; margin-top: 4px;"><em>“Have you seen this person?”</em></figcaption></figure>`
            }
        ]
    }
};

const macroDoc = this;
const { flagScope: FLAG_SCOPE, flagKey: FLAG_KEY, legacyMacroFlagKey, exportFilenamePrefix } = CONFIG.storage;

const fmt = (str, vars = {}) =>
    String(str ?? "").replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? vars[k] : `{${k}}`));

const escapeAttr = str =>
    String(str ?? "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const stripHtml = html => {
    const tmp = document.createElement("div");
    tmp.innerHTML = html ?? "";
    return tmp.textContent?.trim() ?? "";
};

const hasPayload = html => {
    const tmp = document.createElement("div");
    tmp.innerHTML = html ?? "";
    if (tmp.textContent?.trim()) return true;
    return Boolean(tmp.querySelector("img, video, audio, iframe, svg, hr, table"));
};

const deriveTitle = (html, fallback = CONFIG.labels.untitledFallback) => {
    const plain = stripHtml(html);
    if (plain) return plain.length > 42 ? `${plain.slice(0, 42).trim()}…` : plain;
    const tmp = document.createElement("div");
    tmp.innerHTML = html ?? "";
    const img = tmp.querySelector("img");
    if (img) return img.getAttribute("alt")?.trim() || "[Image]";
    if (tmp.querySelector("audio")) return "[Audio]";
    if (tmp.querySelector("video")) return "[Video]";
    return fallback;
};

const toHtml = val => {
    const trimmed = (val ?? "").trim();
    if (!trimmed) return "<p></p>";
    return trimmed.startsWith("<") ? trimmed : `<p>${trimmed}</p>`;
};

// Normalize legacy string entries or exported payloads into { [category]: [{ title, content }] }
const normalizeData = raw => {
    const source = raw?.snippets && typeof raw.snippets === "object" && !Array.isArray(raw.snippets)
        ? raw.snippets
        : raw;
    const out = {};
    let migrated = false;

    if (!source || typeof source !== "object" || Array.isArray(source)) {
        return { data: out, migrated };
    }

    for (const [cat, items] of Object.entries(source)) {
        const cleanCat = String(cat ?? "").trim();
        if (!cleanCat || !Array.isArray(items)) continue;
        const normalizedItems = items
            .map(entry => {
                if (typeof entry === "string") {
                    migrated = true;
                    return { title: deriveTitle(entry), content: entry };
                }
                if (!entry || typeof entry !== "object") return null;
                const content = String(entry.content ?? "");
                if (!hasPayload(content)) return null;
                const title = String(entry.title ?? "").trim() || deriveTitle(content);
                return { title, content };
            })
            .filter(Boolean);

        if (normalizedItems.length) out[cleanCat] = normalizedItems;
    }
    return { data: out, migrated };
};

// Load per-player snippets; seed/migrate if needed
let rawSaved = foundry.utils.deepClone(game.user.getFlag(FLAG_SCOPE, FLAG_KEY));
if (!rawSaved) {
    const legacyMacroData = legacyMacroFlagKey ? macroDoc?.getFlag(FLAG_SCOPE, legacyMacroFlagKey) : null;
    rawSaved = foundry.utils.deepClone(legacyMacroData ?? CONFIG.defaults);
    const { data } = normalizeData(rawSaved);
    await game.user.setFlag(FLAG_SCOPE, FLAG_KEY, data);
    rawSaved = data;
} else {
    const { data, migrated } = normalizeData(rawSaved);
    if (migrated) await game.user.setFlag(FLAG_SCOPE, FLAG_KEY, data);
    rawSaved = data;
}
let snippets = rawSaved;

const getActiveSpeaker = () => {
    const token = canvas.tokens.controlled[0];
    const actor = token?.actor ?? game.user.character;
    const name = token?.name ?? actor?.name ?? game.user.name;
    const speaker = token
        ? ChatMessage.getSpeaker({ token: token.document })
        : actor
            ? ChatMessage.getSpeaker({ actor })
            : ChatMessage.getSpeaker();
    return { name, speaker };
};

const initialSpeaker = getActiveSpeaker();
const firstCat = Object.keys(snippets)[0] ?? CONFIG.labels.defaultCategory;
const firstEntry = snippets[firstCat]?.[0] ?? { title: "", content: "" };
let selected = { cat: firstCat, idx: snippets[firstCat]?.length ? 0 : -1 };
let dragState = null;

// Inline styles only — DialogV2 sanitizes out <style> tags
const S = {
    wrap: "display:grid;grid-template-columns:320px 1fr;gap:12px;height:620px;overflow:hidden;",
    left: "display:grid;grid-template-rows:auto 1fr;gap:6px;border-right:1px solid var(--color-border-light-tertiary);padding-right:10px;height:100%;min-height:0;overflow:hidden;",
    filter: "display:flex;gap:4px;",
    list: "overflow-y:auto;display:flex;flex-direction:column;gap:6px;padding-right:4px;min-height:0;",
    group: "border:1px solid var(--color-border-light-tertiary);border-radius:4px;overflow:hidden;flex:0 0 auto;",
    hdr: "background:rgba(0,0,0,0.25);padding:5px 8px;font-weight:bold;font-size:12px;display:flex;justify-content:space-between;align-items:center;",
    itemBase: "display:flex;align-items:center;gap:6px;padding:5px 8px;font-size:12px;cursor:pointer;border-top:1px solid rgba(255,255,255,0.06);",
    itemActive: "background:rgba(255,140,0,0.22);box-shadow:inset 3px 0 0 var(--color-border-highlight);",
    grip: "cursor:grab;opacity:0.55;flex:0 0 auto;",
    text: "flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;",
    delMini: "opacity:0.5;cursor:pointer;flex:0 0 auto;padding:0 2px;",
    right: "display:grid;grid-template-rows:auto auto auto 1fr auto;gap:8px;min-width:0;height:100%;min-height:0;overflow:hidden;",
    controls: "display:flex;gap:6px;align-items:center;",
    topBtn: "flex:0 0 auto;width:auto;font-size:11px;padding:2px 7px;",
    editorBox: "min-height:0;width:100%;border:1px solid var(--color-border-light-tertiary);border-radius:4px;padding:6px;overflow-y:auto;word-break:break-word;display:flex;flex-direction:column;"
};

const savedToBadge = fmt(CONFIG.labels.savedToUser, { user: game.user.name });

const content = `
<div id="ccs-wrap" style="${S.wrap}">
  <div style="${S.left}">
    <div style="${S.filter}">
      <select id="ccs-cat-filter" style="flex:1;min-width:0;"></select>
      <input id="ccs-search" type="text" placeholder="${escapeAttr(CONFIG.labels.searchPlaceholder)}" style="width:105px;flex:0 0 auto;" />
    </div>
    <div id="ccs-list" style="${S.list}"></div>
  </div>

  <div style="${S.right}">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
      <div style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0;">
        <strong>${escapeAttr(CONFIG.labels.speakingAs)}</strong> <span id="ccs-speaker-name" style="color:var(--color-text-hyperlink);">${escapeAttr(initialSpeaker.name)}</span>
        <span style="opacity:0.65;font-size:11px;margin-left:6px;">${escapeAttr(savedToBadge)}</span>
      </div>
      <div style="display:flex;gap:4px;flex:0 0 auto;">
        <button type="button" id="ccs-import-btn" style="${S.topBtn}" title="${escapeAttr(CONFIG.buttons.import.title)}">
          <i class="${escapeAttr(CONFIG.buttons.import.icon)}"></i> ${escapeAttr(CONFIG.buttons.import.label)}
        </button>
        <button type="button" id="ccs-export-btn" style="${S.topBtn}" title="${escapeAttr(CONFIG.buttons.export.title)}">
          <i class="${escapeAttr(CONFIG.buttons.export.icon)}"></i> ${escapeAttr(CONFIG.buttons.export.label)}
        </button>
        <button type="button" id="ccs-reset-btn" style="${S.topBtn}" title="${escapeAttr(CONFIG.buttons.reset.title)}">
          <i class="${escapeAttr(CONFIG.buttons.reset.icon)}"></i> ${escapeAttr(CONFIG.buttons.reset.label)}
        </button>
      </div>
    </div>

    <div style="${S.controls}">
      <label style="font-size:12px;width:68px;flex:0 0 auto;"><strong>${escapeAttr(CONFIG.labels.categoryLabel)}</strong></label>
      <select id="ccs-cat-sel" style="flex:1;min-width:0;"></select>
      <input id="ccs-cat-new" type="text" placeholder="${escapeAttr(CONFIG.labels.newCategoryPlaceholder)}" style="flex:1;min-width:0;display:none;" />
    </div>

    <div style="${S.controls}">
      <label for="ccs-title-inp" style="font-size:12px;width:68px;flex:0 0 auto;"><strong>${escapeAttr(CONFIG.labels.titleLabel)}</strong></label>
      <input id="ccs-title-inp" type="text" placeholder="${escapeAttr(CONFIG.labels.titlePlaceholder)}" style="flex:1;min-width:0;" />
    </div>

    <div id="ccs-editor-box" style="${S.editorBox}"></div>

    <div style="${S.controls}">
      <button type="button" id="ccs-talk-btn" style="flex:1.2;font-weight:bold;"><i class="${escapeAttr(CONFIG.buttons.talk.icon)}"></i> ${escapeAttr(CONFIG.buttons.talk.label)}</button>
      <button type="button" id="ccs-update-btn" style="flex:1;"><i class="${escapeAttr(CONFIG.buttons.update.icon)}"></i> ${escapeAttr(CONFIG.buttons.update.label)}</button>
      <button type="button" id="ccs-add-btn" style="flex:1;"><i class="${escapeAttr(CONFIG.buttons.add.icon)}"></i> ${escapeAttr(CONFIG.buttons.add.label)}</button>
      <button type="button" id="ccs-del-btn" style="flex:0 0 auto;width:auto;padding:0 10px;" title="${escapeAttr(CONFIG.buttons.del.title)}"><i class="${escapeAttr(CONFIG.buttons.del.icon)}"></i></button>
    </div>
  </div>
</div>`;

let resizeObserver = null;
let controlTokenHookId = null;

await foundry.applications.api.DialogV2.wait({
    window: { title: CONFIG.window.title, icon: CONFIG.window.icon, resizable: true },
    position: { width: CONFIG.window.width, height: CONFIG.window.height },
    content,
    buttons: [
        { action: "close", label: CONFIG.buttons.close.label, icon: CONFIG.buttons.close.icon }
    ],
    render: (ev, dlg) => {
        const el = dlg.element;
        const wrapEl = el.querySelector("#ccs-wrap");
        const headerEl = el.querySelector(".window-header");
        const footerEl = el.querySelector(".form-footer, footer");

        const syncWrapHeight = () => {
            if (!el.isConnected || !wrapEl) return;
            const totalH = el.clientHeight;
            const headerH = headerEl?.offsetHeight ?? 36;
            const footerH = footerEl?.offsetHeight ?? 44;
            const targetH = Math.max(320, totalH - headerH - footerH - 36);
            wrapEl.style.height = `${targetH}px`;
        };
        syncWrapHeight();
        resizeObserver?.disconnect();
        resizeObserver = new ResizeObserver(syncWrapHeight);
        resizeObserver.observe(el);

        const speakerNameEl = el.querySelector("#ccs-speaker-name");
        const refreshSpeakerLabel = () => {
            if (speakerNameEl) speakerNameEl.textContent = getActiveSpeaker().name;
        };
        if (controlTokenHookId !== null) Hooks.off("controlToken", controlTokenHookId);
        controlTokenHookId = Hooks.on("controlToken", refreshSpeakerLabel);

        const listEl = el.querySelector("#ccs-list");
        const filterSel = el.querySelector("#ccs-cat-filter");
        const searchInp = el.querySelector("#ccs-search");
        const catSel = el.querySelector("#ccs-cat-sel");
        const catNew = el.querySelector("#ccs-cat-new");
        const titleInp = el.querySelector("#ccs-title-inp");
        const editorBox = el.querySelector("#ccs-editor-box");
        const talkBtn = el.querySelector("#ccs-talk-btn");
        const updateBtn = el.querySelector("#ccs-update-btn");
        const addBtn = el.querySelector("#ccs-add-btn");
        const delBtn = el.querySelector("#ccs-del-btn");
        const importBtn = el.querySelector("#ccs-import-btn");
        const exportBtn = el.querySelector("#ccs-export-btn");
        const resetBtn = el.querySelector("#ccs-reset-btn");

        const setEditorHtml = (rawHtml) => {
            const html = toHtml(rawHtml);
            editorBox.innerHTML = "";
            const pm = document.createElement("prose-mirror");
            pm.id = "ccs-editor";
            pm.setAttribute("name", "snippet");
            pm.setAttribute("toggled", "false");
            pm.setAttribute("compact", "true");
            pm.setAttribute("value", html);
            pm.value = html;
            pm.style.cssText = "flex:1;width:100%;min-height:140px;display:flex;flex-direction:column;white-space:pre-wrap;word-break:break-word;";
            editorBox.appendChild(pm);
        };

        const getEditorHtml = () => {
            const pm = editorBox.querySelector("#ccs-editor");
            return pm?.value?.trim() ?? "";
        };

        const persist = async (msg) => {
            for (const [k, v] of Object.entries(snippets)) {
                if (!v.length) delete snippets[k];
            }
            await game.user.setFlag(FLAG_SCOPE, FLAG_KEY, snippets);
            if (msg) ui.notifications.info(msg);
            return true;
        };

        const syncCategoryDropdowns = () => {
            const cats = Object.keys(snippets);
            const prevFilter = filterSel.value || "__all__";
            filterSel.innerHTML = `<option value="__all__">${escapeAttr(CONFIG.labels.allCategories)}</option>` +
                cats.map(c => `<option value="${escapeAttr(c)}">${escapeAttr(c)}</option>`).join("");
            filterSel.value = cats.includes(prevFilter) ? prevFilter : "__all__";

            catSel.innerHTML = cats.map(c => `<option value="${escapeAttr(c)}">${escapeAttr(c)}</option>`).join("") +
                `<option value="__new__">${escapeAttr(CONFIG.labels.newCategoryOption)}</option>`;
            if (selected.cat && cats.includes(selected.cat)) {
                catSel.value = selected.cat;
            }
        };

        const selectEntry = (cat, idx) => {
            selected = { cat, idx };
            const entry = snippets[cat]?.[idx] ?? { title: "", content: "" };
            titleInp.value = entry.title ?? "";
            setEditorHtml(entry.content ?? "");
            if (cat && Object.keys(snippets).includes(cat)) {
                catSel.value = cat;
                catNew.style.display = "none";
            }
            renderList();
        };

        const renderList = () => {
            const activeFilter = filterSel.value;
            const query = searchInp.value.trim().toLowerCase();
            listEl.innerHTML = "";

            for (const [cat, entries] of Object.entries(snippets)) {
                if (activeFilter !== "__all__" && activeFilter !== cat) continue;

                const matching = entries
                    .map((entry, idx) => ({
                        entry,
                        idx,
                        title: entry.title || deriveTitle(entry.content),
                        plain: stripHtml(entry.content)
                    }))
                    .filter(item =>
                        !query ||
                        item.title.toLowerCase().includes(query) ||
                        item.plain.toLowerCase().includes(query) ||
                        cat.toLowerCase().includes(query)
                    );

                if (!matching.length && query) continue;

                const group = document.createElement("div");
                group.style.cssText = S.group;

                const hdr = document.createElement("div");
                hdr.style.cssText = S.hdr;
                hdr.innerHTML = `<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeAttr(cat)}</span><span style="opacity:0.6;margin-left:6px;">${entries.length}</span>`;
                hdr.addEventListener("dragover", e => {
                    e.preventDefault();
                    hdr.style.outline = "2px dashed var(--color-border-highlight)";
                });
                hdr.addEventListener("dragleave", () => {
                    hdr.style.outline = "";
                });
                hdr.addEventListener("drop", async e => {
                    e.preventDefault();
                    hdr.style.outline = "";
                    if (!dragState) return;
                    const [moved] = snippets[dragState.cat].splice(dragState.idx, 1);
                    snippets[cat].push(moved);
                    selected = { cat, idx: snippets[cat].length - 1 };
                    dragState = null;
                    await persist();
                    syncCategoryDropdowns();
                    renderList();
                });
                group.appendChild(hdr);

                for (const { idx, title, plain } of matching) {
                    const isActive = selected.cat === cat && selected.idx === idx;
                    const tooltip = plain && plain !== title ? `${title}\n\n${plain}` : title;
                    const row = document.createElement("div");
                    row.draggable = true;
                    row.style.cssText = S.itemBase + (isActive ? S.itemActive : "");
                    row.innerHTML = `
                        <i class="${escapeAttr(CONFIG.icons.dragGrip)}" style="${S.grip}" title="${escapeAttr(CONFIG.tooltips.dragGrip)}"></i>
                        <span style="${S.text}" title="${escapeAttr(tooltip)}">${escapeAttr(title)}</span>
                        <i class="${escapeAttr(CONFIG.icons.miniDelete)}" data-del="1" style="${S.delMini}" title="${escapeAttr(CONFIG.tooltips.miniDelete)}"></i>
                    `;

                    row.addEventListener("mouseenter", () => {
                        if (!isActive) row.style.background = "rgba(255,255,255,0.06)";
                    });
                    row.addEventListener("mouseleave", () => {
                        if (!isActive) row.style.background = "";
                    });

                    row.addEventListener("click", e => {
                        if (e.target.dataset.del) return;
                        selectEntry(cat, idx);
                    });

                    const delIcon = row.querySelector("[data-del]");
                    delIcon.addEventListener("mouseenter", () => { delIcon.style.opacity = "1"; delIcon.style.color = "#ff5555"; });
                    delIcon.addEventListener("mouseleave", () => { delIcon.style.opacity = "0.5"; delIcon.style.color = ""; });
                    delIcon.addEventListener("click", async e => {
                        e.stopPropagation();
                        snippets[cat].splice(idx, 1);
                        if (selected.cat === cat && selected.idx === idx) {
                            selected = { cat: "", idx: -1 };
                        }
                        await persist(CONFIG.notifications.deleted);
                        syncCategoryDropdowns();
                        renderList();
                    });

                    row.addEventListener("dragstart", e => {
                        dragState = { cat, idx };
                        e.dataTransfer.effectAllowed = "move";
                    });
                    row.addEventListener("dragover", e => {
                        e.preventDefault();
                        const rect = row.getBoundingClientRect();
                        const isTop = (e.clientY - rect.top) < rect.height / 2;
                        row.style.borderTop = isTop ? "2px solid var(--color-border-highlight)" : "1px solid rgba(255,255,255,0.06)";
                        row.style.borderBottom = !isTop ? "2px solid var(--color-border-highlight)" : "";
                    });
                    row.addEventListener("dragleave", () => {
                        row.style.borderTop = "1px solid rgba(255,255,255,0.06)";
                        row.style.borderBottom = "";
                    });
                    row.addEventListener("drop", async e => {
                        e.preventDefault();
                        const rect = row.getBoundingClientRect();
                        const insertAfter = (e.clientY - rect.top) >= rect.height / 2;
                        row.style.borderTop = "1px solid rgba(255,255,255,0.06)";
                        row.style.borderBottom = "";
                        if (!dragState) return;

                        const [moved] = snippets[dragState.cat].splice(dragState.idx, 1);
                        let targetIdx = idx;
                        if (dragState.cat === cat && dragState.idx < idx) targetIdx--;
                        if (insertAfter) targetIdx++;

                        snippets[cat].splice(targetIdx, 0, moved);
                        selected = { cat, idx: targetIdx };
                        dragState = null;
                        await persist();
                        syncCategoryDropdowns();
                        renderList();
                    });

                    group.appendChild(row);
                }

                listEl.appendChild(group);
            }
        };

        const getTargetCategory = () => {
            if (catSel.value === "__new__") {
                const name = catNew.value.trim();
                if (!name) return null;
                if (!snippets[name]) snippets[name] = [];
                return name;
            }
            return catSel.value;
        };

        filterSel.addEventListener("change", renderList);
        searchInp.addEventListener("input", renderList);
        catSel.addEventListener("change", () => {
            catNew.style.display = catSel.value === "__new__" ? "block" : "none";
        });

        talkBtn.addEventListener("click", async () => {
            const htmlVal = getEditorHtml();
            if (!hasPayload(htmlVal)) return ui.notifications.warn(CONFIG.notifications.emptySpeak);
            const { speaker } = getActiveSpeaker();
            await ChatMessage.create({
                speaker,
                content: htmlVal,
                style: CONST.CHAT_MESSAGE_STYLES.IC
            });
        });

        updateBtn.addEventListener("click", async () => {
            const htmlVal = getEditorHtml();
            if (!hasPayload(htmlVal)) return ui.notifications.warn(CONFIG.notifications.emptyContent);
            const targetCat = getTargetCategory();
            if (!targetCat) return ui.notifications.warn(CONFIG.notifications.missingCategory);

            const titleVal = titleInp.value.trim() || deriveTitle(htmlVal);
            titleInp.value = titleVal;
            const entry = { title: titleVal, content: htmlVal };

            if (selected.cat && selected.idx >= 0 && snippets[selected.cat]?.[selected.idx] !== undefined) {
                if (selected.cat === targetCat) {
                    snippets[targetCat][selected.idx] = entry;
                } else {
                    snippets[selected.cat].splice(selected.idx, 1);
                    snippets[targetCat].push(entry);
                    selected = { cat: targetCat, idx: snippets[targetCat].length - 1 };
                }
            } else {
                snippets[targetCat].push(entry);
                selected = { cat: targetCat, idx: snippets[targetCat].length - 1 };
            }

            catNew.value = "";
            catNew.style.display = "none";
            if (await persist(CONFIG.notifications.updated)) {
                syncCategoryDropdowns();
                renderList();
            }
        });

        addBtn.addEventListener("click", async () => {
            const htmlVal = getEditorHtml();
            if (!hasPayload(htmlVal)) return ui.notifications.warn(CONFIG.notifications.emptyContent);
            const targetCat = getTargetCategory();
            if (!targetCat) return ui.notifications.warn(CONFIG.notifications.missingCategory);

            const titleVal = titleInp.value.trim() || deriveTitle(htmlVal);
            titleInp.value = titleVal;
            snippets[targetCat].push({ title: titleVal, content: htmlVal });
            selected = { cat: targetCat, idx: snippets[targetCat].length - 1 };
            catNew.value = "";
            catNew.style.display = "none";
            if (await persist(fmt(CONFIG.notifications.added, { title: titleVal, category: targetCat }))) {
                syncCategoryDropdowns();
                renderList();
            }
        });

        delBtn.addEventListener("click", async () => {
            if (!selected.cat || selected.idx < 0) return ui.notifications.warn(CONFIG.notifications.noSelection);
            snippets[selected.cat].splice(selected.idx, 1);
            selected = { cat: "", idx: -1 };
            titleInp.value = "";
            setEditorHtml("");
            if (await persist(CONFIG.notifications.selectedDeleted)) {
                syncCategoryDropdowns();
                renderList();
            }
        });

        exportBtn.addEventListener("click", () => {
            const safeUser = game.user.name.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-|-$/g, "") || "user";
            const dateStr = new Date().toISOString().slice(0, 10);
            const filename = `${exportFilenamePrefix}-${safeUser}-${dateStr}.json`;
            const payload = {
                format: "foundry-character-snippets",
                version: 1,
                exportedAt: new Date().toISOString(),
                exportedBy: game.user.name,
                snippets
            };
            foundry.utils.saveDataToFile(JSON.stringify(payload, null, 2), "application/json", filename);
            ui.notifications.info(fmt(CONFIG.notifications.exported, { filename }));
        });

        importBtn.addEventListener("click", () => {
            const fileInput = document.createElement("input");
            fileInput.type = "file";
            fileInput.accept = ".json,application/json";
            fileInput.addEventListener("change", async () => {
                const file = fileInput.files?.[0];
                if (!file) return;

                let parsed;
                try {
                    const text = await file.text();
                    parsed = JSON.parse(text);
                } catch {
                    return ui.notifications.error(CONFIG.notifications.importReadError);
                }

                const { data: imported } = normalizeData(parsed);
                const catNames = Object.keys(imported);
                const totalCount = catNames.reduce((acc, c) => acc + imported[c].length, 0);

                if (!catNames.length || !totalCount) {
                    return ui.notifications.warn(CONFIG.notifications.importInvalid);
                }

                const mode = await foundry.applications.api.DialogV2.wait({
                    window: { title: CONFIG.labels.importDialogTitle, icon: CONFIG.buttons.import.icon },
                    content: fmt(CONFIG.labels.importDialogBody, { count: totalCount, categories: catNames.length }),
                    buttons: [
                        {
                            action: "merge",
                            label: CONFIG.buttons.importMerge.label,
                            icon: CONFIG.buttons.importMerge.icon,
                            default: true
                        },
                        {
                            action: "replace",
                            label: CONFIG.buttons.importReplace.label,
                            icon: CONFIG.buttons.importReplace.icon
                        },
                        {
                            action: "cancel",
                            label: CONFIG.buttons.close.label,
                            icon: CONFIG.buttons.close.icon
                        }
                    ],
                    rejectClose: false
                });

                if (mode !== "merge" && mode !== "replace") return;

                let appliedCount = 0;
                if (mode === "replace") {
                    snippets = imported;
                    appliedCount = totalCount;
                } else {
                    for (const [cat, items] of Object.entries(imported)) {
                        if (!snippets[cat]) snippets[cat] = [];
                        for (const item of items) {
                            const isDuplicate = snippets[cat].some(
                                existing => existing.title === item.title && existing.content === item.content
                            );
                            if (!isDuplicate) {
                                snippets[cat].push(item);
                                appliedCount++;
                            }
                        }
                    }
                }

                const firstC = Object.keys(snippets)[0] ?? CONFIG.labels.defaultCategory;
                if (snippets[firstC]?.length) {
                    selectEntry(firstC, 0);
                } else {
                    selected = { cat: "", idx: -1 };
                    titleInp.value = "";
                    setEditorHtml("");
                }

                const noteMsg = mode === "replace"
                    ? fmt(CONFIG.notifications.importedReplaced, { count: appliedCount })
                    : fmt(CONFIG.notifications.importedMerged, { count: appliedCount });

                if (await persist(noteMsg)) {
                    syncCategoryDropdowns();
                    renderList();
                }
            });
            fileInput.click();
        });

        resetBtn.addEventListener("click", async () => {
            const ok = await foundry.applications.api.DialogV2.confirm({
                window: { title: CONFIG.labels.resetConfirmTitle },
                content: fmt(CONFIG.labels.resetConfirmBody, { user: escapeAttr(game.user.name) })
            });
            if (!ok) return;
            snippets = foundry.utils.deepClone(CONFIG.defaults);
            const firstC = Object.keys(snippets)[0];
            selected = { cat: firstC, idx: 0 };
            titleInp.value = snippets[firstC][0].title;
            setEditorHtml(snippets[firstC][0].content);
            if (await persist(CONFIG.notifications.restored)) {
                syncCategoryDropdowns();
                renderList();
            }
        });

        titleInp.value = firstEntry.title ?? "";
        setEditorHtml(firstEntry.content ?? "");
        syncCategoryDropdowns();
        renderList();
    },
    close: () => {
        resizeObserver?.disconnect();
        if (controlTokenHookId !== null) {
            Hooks.off("controlToken", controlTokenHookId);
            controlTokenHookId = null;
        }
    },
    rejectClose: false
});