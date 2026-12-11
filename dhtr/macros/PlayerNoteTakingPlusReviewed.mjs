/**
- Character Voice, Notes & Snippets (Foundry VTT v14)
- Configurable per-user macro for character dialogue, quests, tasks, and session notes.
- Supports hidden IDs, status tracking, parent/child dependencies (1 level up/down via drag & drop),
- compact ChatMessage status & dependency rendering, timestamps, sorting, and smart JSON import/export.
 *
- PATCHED (safety/correctness):
-  - Atomic flag writes via foundry.data.operators.ForcedReplacement (v14 native), single-slot backup before destructive operations
-  - Selection is tracked by entry ID (no stale index after drag & drop / delete / merge)
-  - Merge import no longer uses stale indices
-  - New-category input visible when library is empty
-  - Inert HTML parsing (DOMParser), cached plain text, debounced search, pure buildIndex()
-  - Singleton dialog guard (two windows can no longer clobber each other)
-  - Category-name sanitising (dots, "-=", "==", "__proto__"), canvas guard, Firefox drag fix
-  - Popout Insert Palette DialogV2 (unicode symbols & editable/cloneable/draggable categorized snippets stored in __palette)
- 
- suggested icon: icons/sundries/books/book-open-brown.webp
 */

// Singleton guard: a second window would hold a separate in-memory copy and overwrite the first.
const existingDlg = globalThis.__ccsDialog;
if (existingDlg?.rendered) {
    existingDlg.bringToFront?.();
    return;
}

const PALETTE_FLAG_SECTION = "__palette";

const CONFIG = {
    storage: {
        flagScope: "world",
        flagKey: "characterSnippets",
        backupFlagKey: "characterSnippetsBackup",
        legacyMacroFlagKey: "punchlines",
        exportFilenamePrefix: "character-snippets"
    },
    limits: {
        maxImportBytes: 10 * 1024 * 1024,
        searchDebounceMs: 150
    },
    window: {
        title: "Character Voice, Notes & Snippets",
        icon: "fa-solid fa-book-open-reader",
        width: 1020,
        height: 780
    },
    paletteWindow: {
        title: "Insert Symbols & Snippets",
        icon: "fa-solid fa-icons",
        width: 430,
        height: 690
    },
    statuses: {
        none: { label: "None", color: "#888888", bg: "rgba(136,136,136,0.18)" },
        active: { label: "Active", color: "#2b8cbe", bg: "rgba(43,140,190,0.22)" },
        open: { label: "Open", color: "#d9822b", bg: "rgba(217,130,43,0.22)" },
        completed: { label: "Completed", color: "#3d9970", bg: "rgba(61,153,112,0.22)" },
        failed: { label: "Failed", color: "#c93b2b", bg: "rgba(201,59,43,0.22)" },
        wontdo: { label: "Won't Do", color: "#7f8c8d", bg: "rgba(127,140,141,0.22)" }
    },
    labels: {
        speakingAs: "Speaking as:",
        savedToUser: "(Saved to {user})",
        allCategories: "All Categories",
        newCategoryOption: "+ New Category...",
        newCategoryPlaceholder: "New category name...",
        searchPlaceholder: "Filter...",
        sortLabel: "Sort:",
        sortOptions: {
            manual: "Manual Order",
            alphaAsc: "Alphabetical (A → Z)",
            alphaDesc: "Alphabetical (Z → A)",
            modifiedDesc: "Modified (Newest)",
            modifiedAsc: "Modified (Oldest / Untouched)",
            createdDesc: "Created (Newest)",
            createdAsc: "Created (Oldest)"
        },
        dragLinkOnlyHint: "Drag onto Predecessors/Dependents to link (switch Sort to 'Manual Order' to reorder)",
        categoryLabel: "Category:",
        statusLabel: "Status:",
        titleLabel: "Title:",
        titlePlaceholder: "Short label shown in the list...",
        createdLabel: "Created:",
        modifiedLabel: "Modified:",
        noTimestamp: "—",
        parentsLabel: "Predecessors / Parents:",
        parentsDropHint: "Drag entry here to set as parent / prerequisite...",
        childrenLabel: "Dependents / Sub-entries:",
        childrenDropHint: "Drag entry here to add as sub-task / dependent...",
        chatPredecessorsLabel: "Predecessors:",
        chatDependentsLabel: "Dependents:",
        unlinkTooltip: "Remove link",
        jumpTooltip: "Open linked entry",
        defaultCategory: "General",
        untitledFallback: "Untitled Entry",
        deleteConfirmTitle: "Delete Entry?",
        deleteConfirmBody: "<p>Delete <strong>{title}</strong> from <strong>{category}</strong>?</p><p style=\"opacity:0.7;font-size:12px;\">Tip: Hold <strong>Shift</strong> while clicking delete to skip this confirmation.</p>",
        resetConfirmTitle: "Reset Your Library?",
        resetConfirmBody: "<p>Restore all default categories and entries for <strong>{user}</strong>? Your custom edits will be overwritten.</p><p style=\"opacity:0.7;font-size:12px;\">A one-slot backup of your current library is kept.</p>",
        importDialogTitle: "Import Snippets & Notes",
        importDialogBody: "<p>Found <strong>{count}</strong> item(s) across <strong>{categories}</strong> categories.</p><p><strong>Merge</strong> adds new items and updates matching IDs only if the imported version has a newer modified date.</p>",
        replaceConfirmTitle: "Overwrite Entire Library?",
        replaceConfirmBody: "<p>This will permanently delete all <strong>{existing}</strong> existing item(s) and replace them with the <strong>{incoming}</strong> imported item(s).</p><p style=\"opacity:0.7;font-size:12px;\">A one-slot backup of your current library is kept.</p><p>Are you sure you want to continue?</p>",
        paletteSymbolsHeading: "Unicode & Quick Symbols",
        paletteSnippetsHeading: "Template Snippets",
        paletteHint: "Click to insert at cursor • Hold & drag buttons, categories, or templates to reorder.",
        paletteSymbolCharPlaceholder: "Char (e.g. ☐)",
        paletteSymbolLabelPlaceholder: "Tooltip / label",
        paletteSnippetTitlePlaceholder: "Template button label...",
        paletteSnippetHtmlPlaceholder: "HTML template to insert at cursor...",
        paletteDeleteSnippetTitle: "Delete Template Snippet?",
        paletteDeleteSnippetBody: "<p>Delete template snippet <strong>{title}</strong>?</p>",
        paletteResetTitle: "Reset Symbols & Templates?",
        paletteResetBody: "<p>Restore the default unicode buttons and template snippets?</p>"
    },
    buttons: {
        palette: { label: "Insert", title: "Open popout symbols & template snippets palette", icon: "fa-solid fa-icons" },
        talk: { label: "Speak", icon: "fa-solid fa-comment-dots" },
        update: { label: "Update", icon: "fa-solid fa-pen-to-square" },
        add: { label: "Save New", icon: "fa-solid fa-plus" },
        del: { title: "Delete selected (Shift+Click to skip confirmation)", icon: "fa-solid fa-trash" },
        export: { label: "Export", title: "Download your library as a JSON file", icon: "fa-solid fa-file-export" },
        import: { label: "Import", title: "Import items from a JSON file", icon: "fa-solid fa-file-import" },
        importMerge: { label: "Merge (Smart ID Sync)", icon: "fa-solid fa-code-merge" },
        importReplace: { label: "Replace All", icon: "fa-solid fa-arrows-rotate" },
        reset: { label: "Reset", title: "Restore your personal list to defaults", icon: "fa-solid fa-rotate-left" },
        close: { label: "Close", icon: "fa-solid fa-xmark" }
    },
    icons: {
        dragGrip: "fa-solid fa-grip-vertical",
        miniDelete: "fa-solid fa-xmark",
        clock: "fa-regular fa-clock",
        parentLink: "fa-solid fa-arrow-turn-up",
        childLink: "fa-solid fa-diagram-project"
    },
    tooltips: {
        dragGrip: "Drag to reorder, move category, or drop into Predecessors/Dependents",
        miniDelete: "Delete entry (Shift+Click to skip confirmation)"
    },
    notifications: {
        emptySpeak: "Nothing to send.",
        emptyContent: "Content cannot be empty.",
        missingCategory: "Enter a category name.",
        noSelection: "No entry selected.",
        selectFirstToLink: "Select or save an entry first before linking dependencies.",
        cannotLinkSelf: "An entry cannot be linked to itself.",
        cycleBlocked: "Cannot link: that would create a circular dependency loop.",
        alreadyLinked: "Those entries are already linked.",
        linkedUpdated: "Dependency link updated.",
        updated: "Entry updated.",
        added: "Added \"{title}\" to \"{category}\".",
        deleted: "Deleted \"{title}\".",
        restored: "Restored default library.",
        exported: "Exported library to {filename}.",
        importedMerged: "Merge complete: {added} added, {updated} updated (newer), {skipped} unchanged/older.",
        importedReplaced: "Replaced library with {count} imported item(s).",
        importInvalid: "Invalid JSON file: no valid categories or entries found.",
        importReadError: "Could not read or parse the selected JSON file.",
        importTooLarge: "Import file is too large.",
        saveFailed: "Could not save your library. Your changes are still in this window — export a copy to be safe.",
        paletteEditorUnavailable: "Main editor is not open.",
        paletteSaved: "Insert palette saved.",
        paletteCloned: "Cloned template \"{title}\".",
        paletteRestored: "Default symbols & template snippets restored.",
        paletteMissingSymbol: "Enter a character or text to insert.",
        paletteMissingSnippet: "Template content cannot be empty."
    },
    defaultPalette: {
        symbols: [
            { id: "sym_unchecked", char: "☐", label: "Unchecked Box (Open Task)" },
            { id: "sym_checked", char: "☑", label: "Checked Box (Completed)" },
            { id: "sym_crossed", char: "☒", label: "Crossed Box (Failed / Cancelled)" },
            { id: "sym_bullet", char: "•", label: "Bullet Dot" },
            { id: "sym_arrow", char: "→", label: "Arrow" },
            { id: "sym_emdash", char: "—", label: "Em Dash" },
            { id: "sym_star_full", char: "★", label: "Filled Star (Important)" },
            { id: "sym_star_empty", char: "☆", label: "Empty Star" },
            { id: "sym_warn", char: "⚠", label: "Warning Sign" },
            { id: "sym_spark", char: "✦", label: "Four-Point Star / Clue" },
            { id: "sym_dagger", char: "†", label: "Dagger / Footnote" },
            { id: "sym_section", char: "§", label: "Section / Law" },
            { id: "sym_diamond", char: "♦", label: "Diamond" },
            { id: "sym_spade", char: "♠", label: "Spade" },
            { id: "sym_club", char: "♣", label: "Club" },
            { id: "sym_heart", char: "♥", label: "Heart" }
        ],
        snippets: {
            "NPCs & Characters": [
                {
                    id: "tpl_npc_dossier",
                    title: "NPC Dossier Card",
                    html: `<div style="border: 1px solid rgba(140,140,160,0.45); background: rgba(140,140,160,0.08); padding: 8px; border-radius: 4px;"><p style="margin: 0 0 4px 0;"><strong>NPC Name</strong> — <em>Role / Faction (Attitude)</em></p><p style="margin: 0 0 4px 0;"><strong>Appearance &amp; Mannerism:</strong> Describe distinguishing traits...</p><p style="margin: 0;"><strong>Motivation / Secret:</strong> What they want or hide...</p></div>`
                },
                {
                    id: "tpl_npc_quick",
                    title: "NPC Quick Line",
                    html: `<p><strong>Name</strong> <em>(Role, Location)</em> — Key detail, allegiance, or debt owed.</p>`
                }
            ],
            "Quests & Tasks": [
                {
                    id: "tpl_quest_block",
                    title: "Quest Header & Objectives",
                    html: `<p><strong>Patron:</strong> Name <em>(Location)</em><br><strong>Reward:</strong> Gold / Favor / Item</p><ul><li>☐ First objective</li><li>☐ Second objective</li><li>☑ Completed lead</li></ul>`
                },
                {
                    id: "tpl_checklist_row",
                    title: "Task Checklist",
                    html: `<ul><li>☐ Task item one</li><li>☐ Task item two</li></ul>`
                }
            ],
            "Locations & Clues": [
                {
                    id: "tpl_location_card",
                    title: "Location Header & Clue",
                    html: `<p><strong>District / Region:</strong> Name • <strong>Status / Threat:</strong> Calm / Guarded</p><blockquote style="border-left: 3px solid #6b8cae; padding-left: 8px; margin: 4px 0;"><em>“Notable detail, rumor, or environmental clue...”</em></blockquote>`
                },
                {
                    id: "tpl_rumor_quote",
                    title: "Rumor / Hook Callout",
                    html: `<blockquote style="border-left: 3px solid #c99a2e; padding-left: 8px; margin: 4px 0;"><p style="margin: 0 0 4px 0;"><strong>Rumor / Hook</strong></p><p style="margin: 0;">Write rumor or lead details here...</p></blockquote>`
                }
            ],
            "Handouts & Tables": [
                {
                    id: "tpl_parchment_note",
                    title: "Weathered Parchment Note",
                    html: `<div style="border: 1px dashed #8a7356; padding: 8px; background: rgba(180, 155, 115, 0.12); font-family: Georgia, serif;"><p style="margin: 0 0 4px 0; text-transform: uppercase; letter-spacing: 1px; font-size: 11px;"><strong>Recovered Note</strong></p><p style="margin: 0;"><em>“Inscribed message or letter text...”</em></p></div>`
                },
                {
                    id: "tpl_two_col_table",
                    title: "2-Column Ledger / Terms Table",
                    html: `<table style="width: 100%; border-collapse: collapse; font-size: 12px;"><thead><tr><th style="text-align: left; border-bottom: 1px solid currentColor; padding: 2px 4px;">Item / Term</th><th style="text-align: left; border-bottom: 1px solid currentColor; padding: 2px 4px;">Details / Holder</th></tr></thead><tbody><tr><td style="padding: 2px 4px;"><strong>Entry 1</strong></td><td style="padding: 2px 4px;">Notes...</td></tr><tr><td style="padding: 2px 4px;"><strong>Entry 2</strong></td><td style="padding: 2px 4px;">Notes...</td></tr></tbody></table>`
                },
                {
                    id: "tpl_scene_cue",
                    title: "Centered Scene Card",
                    html: `<div style="text-align: center; padding: 6px 0;"><hr><p style="margin: 4px 0; font-variant: small-caps; letter-spacing: 1.5px;"><strong>— Scene Transition or Dramatic Cue —</strong></p><hr></div>`
                }
            ]
        }
    },
    defaults: {
        "Quests": [
            {
                id: "default_quest_sunken_bell",
                status: "active",
                title: "The Sunken Bell of Oakhaven",
                content: `<p><strong>Patron:</strong> Archivist Mirella <em>(Old Quarter Library)</em><br><strong>Reward:</strong> 250 gp + safe-conduct writ</p><ul><li>☐ Question the harbor master about the missing survey barge</li><li>☐ Recover the bronze sounding-bell before the spring tide</li><li>☑ Translate the rubbing from the sea-wall inscription</li></ul>`,
                parents: []
            },
            {
                id: "default_quest_red_lantern",
                status: "open",
                title: "Whispers at the Red Lantern",
                content: `<blockquote style="border-left: 3px solid #c99a2e; padding-left: 8px; margin: 4px 0;"><p style="margin: 0 0 4px 0;"><strong>Rumor / Hook</strong></p><p style="margin: 0;">Smugglers moving crates marked with a <em>crescent key</em> know where the survey barge went down.</p></blockquote>`,
                parents: ["default_quest_sunken_bell"]
            },
            {
                id: "default_quest_highwatch",
                status: "completed",
                title: "Escort to Highwatch",
                content: `<p>Delivered the sealed diplomatic satchel intact despite the ridge ambush. Captain Vane owes the party a favor.</p>`,
                parents: []
            }
        ],
        "Tasks": [
            {
                id: "default_task_downtime",
                status: "active",
                title: "Session Prep & Downtime Checklist",
                content: `<p><strong>Before Next Rest / Departure:</strong></p><ul><li>☐ Restock rations, torches, and healing supplies</li><li>☐ Identify the etched silver ring found in the vault</li><li>☐ Pay stable fees and collect repaired armor</li><li>☑ Split coin from the last contract</li></ul>`,
                parents: []
            },
            {
                id: "default_task_treasury",
                status: "open",
                title: "Party Treasury & Loot Ledger",
                content: `<table style="width: 100%; border-collapse: collapse; font-size: 12px;"><thead><tr><th style="text-align: left; border-bottom: 1px solid currentColor; padding: 2px 4px;">Item / Fund</th><th style="text-align: left; border-bottom: 1px solid currentColor; padding: 2px 4px;">Holder / Notes</th></tr></thead><tbody><tr><td style="padding: 2px 4px;"><strong>420 gp</strong></td><td style="padding: 2px 4px;">Common party pouch</td></tr><tr><td style="padding: 2px 4px;"><strong>Scroll of Dispel</strong></td><td style="padding: 2px 4px;">Carried by party caster</td></tr><tr><td style="padding: 2px 4px;"><strong>Signet Ring</strong></td><td style="padding: 2px 4px;">Evidence — do not sell</td></tr></tbody></table>`,
                parents: ["default_task_downtime"]
            },
            {
                id: "default_task_shopping",
                status: "open",
                title: "Crafting & Shopping Wishlist",
                content: `<p><strong>Target Gear & Components:</strong></p><ul><li><strong>Silvered Weapon Coating</strong> — check local alchemist</li><li><strong>Fine Spyglass</strong> — ~100 gp at the docks</li><li><strong>300 gp Diamond</strong> — spell component reserve</li></ul>`,
                parents: ["default_task_downtime"]
            }
        ],
        "Notes": [
            {
                id: "default_note_corvus",
                status: "none",
                title: "NPC Dossier — Lord Corvus Vance",
                content: `<div style="border: 1px solid rgba(140,140,160,0.45); background: rgba(140,140,160,0.08); padding: 8px; border-radius: 4px;"><p style="margin: 0 0 4px 0;"><strong>Corvus Vance</strong> — <em>Harbor Magistrate (Neutral / Cautious)</em></p><p style="margin: 0;"><strong>Notes:</strong> Speaks softly, always accompanied by two silent clerks. Secretly funding the dockworkers' guild against the merchant syndicate.</p></div>`,
                parents: []
            },
            {
                id: "default_note_glassworks",
                status: "none",
                title: "Location & Clues — The Glassworks",
                content: `<p><strong>District:</strong> Lower Foundry • <strong>Watch Presence:</strong> Light after sundown</p><blockquote style="border-left: 3px solid #6b8cae; padding-left: 8px; margin: 4px 0;"><em>“The side cellar door unlocks only when the furnace damper is closed.”</em></blockquote>`,
                parents: ["default_note_corvus"]
            },
            {
                id: "default_note_recap",
                status: "none",
                title: "Session Recap Scratchpad",
                content: `<p><strong>Key Events:</strong></p><ul><li>Arrived at the border checkpoint under heavy rain; bluffed past the inspection.</li><li>Met contact at the apothecary and learned the courier was intercepted.</li><li><strong>Next Session:</strong> Track the courier's wagon north toward the old quarry.</li></ul>`,
                parents: []
            }
        ],
        "Combat & Dramatic Callouts": [
            {
                status: "none",
                title: "Battle Cry — Hold the Line",
                content: `<p><em>*Steps forward, weapon raised, voice carrying over the din*</em></p><blockquote style="border-left: 3px solid #b83227; padding-left: 8px; margin: 4px 0;"><strong>“Hold your ground! Not one step back until the last of us is clear!”</strong></blockquote>`
            },
            {
                status: "none",
                title: "Tactical Warning — Flank Exposed",
                content: `<p><strong style="color: #c96a1b;">⚠ ALERT:</strong> <em>“Watch the left flank—they’re trying to cut off our retreat! Cover the doorway!”</em></p>`
            },
            {
                status: "none",
                title: "Last Stand — Defiant Vow",
                content: `<p><em>*Wipes blood from their lip and offers a cold, steady smile*</em></p><p>“You brought enough blades to start a war, friend—let’s see if you brought enough to finish one.”</p>`
            }
        ],
        "Social, Intrigue & Negotiation": [
            {
                status: "none",
                title: "Formal Proposal — Sealed Terms",
                content: `<div style="border: 1px solid rgba(150,130,90,0.5); background: rgba(150,130,90,0.08); padding: 8px; border-radius: 4px;"><p style="margin: 0 0 4px 0;"><strong>A Mutual Proposition</strong></p><p style="margin: 0;"><em>“Silence costs nothing, information costs coin, and betrayal costs everything. Which currency are we dealing in tonight?”</em></p></div>`
            },
            {
                status: "none",
                title: "Subtle Whisper — Private Aside",
                content: `<p style="opacity: 0.85;"><em>*Leans in just close enough to be heard beneath the ambient noise*</em><br>“Smile and nod like I just told a bad joke—we’re being watched from the balcony.”</p>`
            },
            {
                status: "none",
                title: "Quick Reference — Diplomatic Ledger",
                content: `<table style="width: 100%; border-collapse: collapse; font-size: 12px;"><thead><tr><th style="text-align: left; border-bottom: 1px solid currentColor; padding: 2px 4px;">Term</th><th style="text-align: left; border-bottom: 1px solid currentColor; padding: 2px 4px;">Condition</th></tr></thead><tbody><tr><td style="padding: 2px 4px;"><strong>Safe Passage</strong></td><td style="padding: 2px 4px;">Weapons sheathed until sundown</td></tr><tr><td style="padding: 2px 4px;"><strong>Payment</strong></td><td style="padding: 2px 4px;">Half upfront, half upon delivery</td></tr></tbody></table>`
            }
        ],
        "Atmospheric & Visual Handouts": [
            {
                status: "none",
                title: "Framed Clue — Weathered Parchment",
                content: `<div style="border: 1px dashed #8a7356; padding: 8px; background: rgba(180, 155, 115, 0.12); font-family: Georgia, serif;"><p style="margin: 0 0 4px 0; text-transform: uppercase; letter-spacing: 1px; font-size: 11px;"><strong>Recovered Note</strong></p><p style="margin: 0;"><em>“Meet where the old bell tower casts its shadow at dusk. Come alone.”</em></p></div>`
            },
            {
                status: "none",
                title: "Centered Scene Card — Dramatic Cue",
                content: `<div style="text-align: center; padding: 6px 0;"><hr><p style="margin: 4px 0; font-variant: small-caps; letter-spacing: 1.5px;"><strong>— A Sudden Silence Falls Over the Room —</strong></p><hr></div>`
            },
            {
                status: "none",
                title: "Styled Image Frame — Sepia Portrait",
                content: `<figure style="margin: 0; text-align: center;"><img src="icons/svg/mystery-man.svg" alt="Character portrait" style="max-width: 140px; border: 2px solid #6e5a41; border-radius: 4px; filter: sepia(0.55) contrast(1.08);"><figcaption style="font-size: 11px; opacity: 0.8; margin-top: 4px;"><em>“Have you seen this person?”</em></figcaption></figure>`
            }
        ]
    }
};

const macroDoc = this;
const { flagScope: FLAG_SCOPE, flagKey: FLAG_KEY, backupFlagKey: BACKUP_KEY, legacyMacroFlagKey, exportFilenamePrefix } = CONFIG.storage;
const VALID_STATUS_KEYS = new Set(Object.keys(CONFIG.statuses));

const normalizeStatus = (val) => {
    const key = String(val ?? "").trim().toLowerCase().replace(/[^a-z]/g, "");
    return VALID_STATUS_KEYS.has(key) ? key : "none";
};

const fmt = (str, vars = {}) =>
    String(str ?? "").replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? vars[k] : `{${k}}`));

const escapeAttr = str =>
    String(str ?? "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const generateId = () =>
    typeof foundry?.utils?.randomID === "function"
        ? foundry.utils.randomID(16)
        : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;

/**
- Category names are object keys inside a Foundry flag. Dots would be expanded into nested objects,
- leading "-=" / "==" are Foundry delete/replace operators, and "__proto__" breaks plain objects.
 */
const sanitizeCategoryName = (name) => {
    let s = String(name ?? "").trim().replace(/\./g, "·").replace(/^(?:-=|==)+/, "").trim();
    if (s === "__proto__") s = "_proto_";
    if (s === PALETTE_FLAG_SECTION) s = "_palette_";
    return s;
};

const normalizeIsoDate = (val, fallbackIso) => {
    if (typeof val === "string" && val.trim()) {
        const parsed = Date.parse(val);
        if (!Number.isNaN(parsed)) return new Date(parsed).toISOString();
    } else if (typeof val === "number" && Number.isFinite(val)) {
        return new Date(val).toISOString();
    }
    return fallbackIso;
};

const formatDisplayDate = (isoStr) => {
    if (!isoStr) return CONFIG.labels.noTimestamp;
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return CONFIG.labels.noTimestamp;
    return d.toLocaleString(undefined, {
        year: "numeric",
        month: "short",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit"
    });
};

// Inert parsing: DOMParser documents never load images or run handlers.
const parseHtml = html => new DOMParser().parseFromString(String(html ?? ""), "text/html").body;

const stripHtml = html => parseHtml(html).textContent?.trim() ?? "";

const hasPayload = html => {
    const body = parseHtml(html);
    if (body.textContent?.trim()) return true;
    return Boolean(body.querySelector("img, video, audio, iframe, svg, hr, table"));
};

const deriveTitle = (html, fallback = CONFIG.labels.untitledFallback) => {
    const body = parseHtml(html);
    const plain = body.textContent?.trim() ?? "";
    if (plain) return plain.length > 42 ? `${plain.slice(0, 42).trim()}…` : plain;
    const img = body.querySelector("img");
    if (img) return img.getAttribute("alt")?.trim() || "[Image]";
    if (body.querySelector("audio")) return "[Audio]";
    if (body.querySelector("video")) return "[Video]";
    return fallback;
};

// Plain-text cache keyed by entry object (entries are replaced on edit, so the cache self-invalidates).
const plainCache = new WeakMap();
const getPlain = (entry) => {
    const cached = plainCache.get(entry);
    if (cached && cached.content === entry.content) return cached.plain;
    const plain = stripHtml(entry.content);
    plainCache.set(entry, { content: entry.content, plain });
    return plain;
};

const toHtml = val => {
    const trimmed = (val ?? "").trim();
    if (!trimmed) return "<p></p>";
    return trimmed.startsWith("<") ? trimmed : `<p>${trimmed}</p>`;
};

/**
- Normalizes the popout palette section { symbols: [...], snippets: { cat: [...] } }.
 */
const normalizePalette = (rawPal) => {
    if (!rawPal || typeof rawPal !== "object" || Array.isArray(rawPal)) {
        return foundry.utils.deepClone(CONFIG.defaultPalette);
    }

    const symbols = Array.isArray(rawPal.symbols)
        ? rawPal.symbols
            .map(s => {
                if (typeof s === "string" && s.trim()) {
                    return { id: generateId(), char: s.trim(), label: s.trim() };
                }
                if (!s || typeof s !== "object") return null;
                const char = String(s.char ?? "").trim();
                if (!char) return null;
                return {
                    id: typeof s.id === "string" && s.id.trim() ? s.id.trim() : generateId(),
                    char,
                    label: String(s.label ?? "").trim() || char
                };
            })
            .filter(Boolean)
        : foundry.utils.deepClone(CONFIG.defaultPalette.symbols);

    const snippetsMap = {};
    if (rawPal.snippets && typeof rawPal.snippets === "object" && !Array.isArray(rawPal.snippets)) {
        for (const [cat, items] of Object.entries(rawPal.snippets)) {
            const cleanCat = sanitizeCategoryName(cat);
            if (!cleanCat || !Array.isArray(items)) continue;
            const normItems = items
                .map(item => {
                    if (!item || typeof item !== "object") return null;
                    const html = String(item.html ?? item.content ?? "");
                    if (!hasPayload(html)) return null;
                    const title = String(item.title ?? "").trim() || deriveTitle(html);
                    return {
                        id: typeof item.id === "string" && item.id.trim() ? item.id.trim() : generateId(),
                        title,
                        html
                    };
                })
                .filter(Boolean);
            if (normItems.length) (snippetsMap[cleanCat] ??= []).push(...normItems);
        }
    } else {
        Object.assign(snippetsMap, foundry.utils.deepClone(CONFIG.defaultPalette.snippets));
    }

    return { symbols, snippets: snippetsMap };
};

/**
- Normalizes entries into { id, title, status, content, created, modified, parents }
- and extracts optional __palette section if present.
 */
const normalizeData = raw => {
    const source = raw?.snippets && typeof raw.snippets === "object" && !Array.isArray(raw.snippets)
        ? raw.snippets
        : raw;
    const out = {};
    let migrated = false;
    const nowIso = new Date().toISOString();
    const seenIds = new Set();

    const rawPaletteCandidate = source?.[PALETTE_FLAG_SECTION] ?? raw?.[PALETTE_FLAG_SECTION] ?? null;
    const hasExplicitPalette = Boolean(rawPaletteCandidate && typeof rawPaletteCandidate === "object");
    const palette = normalizePalette(rawPaletteCandidate);
    if (!hasExplicitPalette) migrated = true;

    if (!source || typeof source !== "object" || Array.isArray(source)) {
        return { data: out, palette, migrated };
    }

    for (const [cat, items] of Object.entries(source)) {
        if (cat === PALETTE_FLAG_SECTION) continue;
        const cleanCat = sanitizeCategoryName(cat);
        if (!cleanCat || !Array.isArray(items)) continue;
        if (cleanCat !== cat) migrated = true;

        const normalizedItems = items
            .map(entry => {
                if (typeof entry === "string") {
                    migrated = true;
                    const id = generateId();
                    seenIds.add(id);
                    return {
                        id,
                        title: deriveTitle(entry),
                        status: "none",
                        content: entry,
                        created: nowIso,
                        modified: nowIso,
                        parents: []
                    };
                }
                if (!entry || typeof entry !== "object") return null;

                const content = String(entry.content ?? "");
                if (!hasPayload(content)) return null;

                const title = String(entry.title ?? "").trim() || deriveTitle(content);
                let id = typeof entry.id === "string" && entry.id.trim() ? entry.id.trim() : "";
                if (!id || seenIds.has(id)) {
                    id = generateId();
                    migrated = true;
                }
                seenIds.add(id);

                if (!entry.status || !entry.created || !entry.modified || !Array.isArray(entry.parents)) migrated = true;
                const status = normalizeStatus(entry.status);
                const created = normalizeIsoDate(entry.created, nowIso);
                const modified = normalizeIsoDate(entry.modified, created);
                const parents = Array.isArray(entry.parents)
                    ? Array.from(new Set(entry.parents.map(p => String(p ?? "").trim()).filter(p => p && p !== id)))
                    : [];

                return { id, title, status, content, created, modified, parents };
            })
            .filter(Boolean);

        // Two raw names can sanitise to the same key; append instead of overwriting.
        if (normalizedItems.length) (out[cleanCat] ??= []).push(...normalizedItems);
    }

    return { data: out, palette, migrated };
};

const countEntries = (obj) =>
    Object.entries(obj ?? {}).reduce(
        (sum, [k, arr]) => (k === PALETTE_FLAG_SECTION ? sum : sum + (Array.isArray(arr) ? arr.length : 0)),
        0
    );

/**
- Atomic replace of a flag using Foundry v14's ForcedReplacement operator
- (no merge, no leftovers from deleted categories) in a single update.
 */
const writeFlag = (key, value) => {
    const ForcedReplacement = foundry.data?.operators?.ForcedReplacement;
    const flagUpdate = ForcedReplacement
        ? { [key]: new ForcedReplacement(value) }
        : { [`==${key}`]: value };
    return game.user.update({ flags: { [FLAG_SCOPE]: flagUpdate } });
};

const buildFlagPayload = (snippetsObj, paletteObj) => ({
    ...snippetsObj,
    [PALETTE_FLAG_SECTION]: paletteObj
});

// Load per-player library; seed/migrate if needed
let rawSaved = foundry.utils.deepClone(game.user.getFlag(FLAG_SCOPE, FLAG_KEY));
let paletteData;
if (!rawSaved) {
    const legacyMacroData = legacyMacroFlagKey ? macroDoc?.getFlag(FLAG_SCOPE, legacyMacroFlagKey) : null;
    rawSaved = foundry.utils.deepClone(legacyMacroData ?? CONFIG.defaults);
    const { data, palette } = normalizeData(rawSaved);
    paletteData = palette;
    await writeFlag(FLAG_KEY, buildFlagPayload(data, paletteData));
    rawSaved = data;
} else {
    const { data, palette, migrated } = normalizeData(rawSaved);
    paletteData = palette;
    if (migrated) {
        // Keep the untouched original once before rewriting it in migrated form.
        try {
            await writeFlag(BACKUP_KEY, { savedAt: new Date().toISOString(), reason: "migration", data: rawSaved });
        } catch (err) {
            console.warn("Character Snippets | Could not write migration backup", err);
        }
        await writeFlag(FLAG_KEY, buildFlagPayload(data, paletteData));
    }
    rawSaved = data;
}
let snippets = rawSaved;

/**
- Graph helper utilities. buildIndex() is pure (no mutation); pruneParents() cleans dangling links.
 */
const buildIndex = () => {
    const byId = new Map();         // id -> { cat, idx, entry }
    const childrenById = new Map(); // parentId -> Array<{ cat, idx, entry }>

    for (const [cat, items] of Object.entries(snippets)) {
        items.forEach((entry, idx) => {
            byId.set(entry.id, { cat, idx, entry });
            childrenById.set(entry.id, []);
        });
    }

    for (const [cat, items] of Object.entries(snippets)) {
        items.forEach((entry, idx) => {
            for (const pid of entry.parents ?? []) {
                if (pid !== entry.id && childrenById.has(pid)) childrenById.get(pid).push({ cat, idx, entry });
            }
        });
    }

    return { byId, childrenById };
};

const pruneParents = () => {
    const ids = new Set();
    for (const items of Object.values(snippets)) for (const e of items) ids.add(e.id);
    for (const items of Object.values(snippets)) {
        for (const e of items) {
            const list = Array.isArray(e.parents) ? e.parents : [];
            e.parents = Array.from(new Set(list.filter(pid => pid !== e.id && ids.has(pid))));
        }
    }
};

const isAncestorOf = (candidateAncestorId, nodeId, byId) => {
    if (candidateAncestorId === nodeId) return true;
    const visited = new Set();
    const stack = [...(byId.get(nodeId)?.entry?.parents ?? [])];
    while (stack.length) {
        const curr = stack.pop();
        if (curr === candidateAncestorId) return true;
        if (visited.has(curr)) continue;
        visited.add(curr);
        const parents = byId.get(curr)?.entry?.parents ?? [];
        for (const p of parents) stack.push(p);
    }
    return false;
};

/**
- Builds the ChatMessage HTML, including a status header and compact dependency footer when applicable.
 */
const buildChatHtml = ({ bodyHtml, title, statusKey, entryId }) => {
    const normStatus = normalizeStatus(statusKey);
    const statusDef = CONFIG.statuses[normStatus] ?? CONFIG.statuses.none;

    let parentNodes = [];
    let childNodes = [];
    if (entryId) {
        const { byId, childrenById } = buildIndex();
        const node = byId.get(entryId);
        if (node) {
            parentNodes = (node.entry.parents ?? []).map(pid => byId.get(pid)).filter(Boolean);
            childNodes = childrenById.get(entryId) ?? [];
        }
    }

    const hasStatus = normStatus !== "none";
    const hasDeps = parentNodes.length > 0 || childNodes.length > 0;

    if (!hasStatus && !hasDeps) return bodyHtml;

    const headerHtml = hasStatus
        ? `<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;padding-bottom:4px;margin-bottom:5px;border-bottom:1px solid rgba(128,128,128,0.28);">
             <strong style="font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeAttr(title || deriveTitle(bodyHtml))}</strong>
             <span style="flex:0 0 auto;font-size:10px;font-weight:bold;padding:1px 6px;border-radius:3px;color:${statusDef.color};background:${statusDef.bg};border:1px solid ${statusDef.color};text-transform:uppercase;letter-spacing:0.4px;">${escapeAttr(statusDef.label)}</span>
           </div>`
        : "";

    const formatDepItem = (depNode) => {
        const st = normalizeStatus(depNode.entry.status);
        const stMeta = CONFIG.statuses[st];
        const stTag = st !== "none"
            ? ` <span style="color:${stMeta.color};font-weight:bold;">[${escapeAttr(stMeta.label)}]</span>`
            : "";
        return `${escapeAttr(depNode.entry.title)}${stTag}`;
    };

    let footerHtml = "";
    if (hasDeps) {
        const lines = [];
        if (parentNodes.length) {
            lines.push(`<div><strong>↑ ${escapeAttr(CONFIG.labels.chatPredecessorsLabel)}</strong> ${parentNodes.map(formatDepItem).join(" • ")}</div>`);
        }
        if (childNodes.length) {
            lines.push(`<div><strong>↓ ${escapeAttr(CONFIG.labels.chatDependentsLabel)}</strong> ${childNodes.map(formatDepItem).join(" • ")}</div>`);
        }
        footerHtml = `<div style="margin-top:6px;padding-top:4px;border-top:1px dashed rgba(128,128,128,0.35);font-size:10px;line-height:1.35;opacity:0.85;">${lines.join("")}</div>`;
    }

    return `${headerHtml}${bodyHtml}${footerHtml}`;
};

const getActiveSpeaker = () => {
    const token = canvas?.tokens?.controlled?.[0];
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
const firstEntry = snippets[firstCat]?.[0] ?? null;
let selected = { cat: firstCat, idx: firstEntry ? 0 : -1 };
let dragState = null; // { id }

/** ID-based position helpers: indices go stale after any splice, IDs do not. */
const locateById = (id) => {
    if (!id) return null;
    for (const [cat, arr] of Object.entries(snippets)) {
        const idx = arr.findIndex(e => e.id === id);
        if (idx >= 0) return { cat, idx };
    }
    return null;
};
const currentSelectedId = () =>
    (selected.cat && selected.idx >= 0 ? snippets[selected.cat]?.[selected.idx]?.id ?? null : null);
const restoreSelection = (id) => {
    selected = locateById(id) ?? { cat: "", idx: -1 };
};

// Inline styles only — DialogV2 sanitizes out <style> tags
const S = {
    wrap: "display:grid;grid-template-columns:355px 1fr;gap:12px;height:660px;overflow:hidden;",
    left: "display:grid;grid-template-rows:auto auto 1fr;gap:6px;border-right:1px solid var(--color-border-light-tertiary);padding-right:10px;height:100%;min-height:0;overflow:hidden;",
    filterRow: "display:flex;gap:4px;",
    sortRow: "display:flex;gap:6px;align-items:center;font-size:11px;",
    list: "overflow-y:auto;display:flex;flex-direction:column;gap:6px;padding-right:4px;min-height:0;",
    group: "border:1px solid var(--color-border-light-tertiary);border-radius:4px;overflow:hidden;flex:0 0 auto;",
    hdr: "background:rgba(0,0,0,0.25);padding:5px 8px;font-weight:bold;font-size:12px;display:flex;justify-content:space-between;align-items:center;",
    itemBase: "display:flex;align-items:center;gap:5px;padding:5px 8px;font-size:12px;cursor:pointer;border-top:1px solid rgba(255,255,255,0.06);",
    itemActive: "background:rgba(255,140,0,0.22);box-shadow:inset 3px 0 0 var(--color-border-highlight);",
    grip: "cursor:grab;opacity:0.55;flex:0 0 auto;",
    statusDot: "width:7px;height:7px;border-radius:50%;flex:0 0 auto;",
    text: "flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;",
    relBadge: "font-size:10px;opacity:0.7;background:rgba(255,255,255,0.08);padding:0 4px;border-radius:3px;flex:0 0 auto;",
    delMini: "opacity:0.5;cursor:pointer;flex:0 0 auto;padding:0 2px;",
    right: "display:grid;grid-template-rows:auto auto auto auto auto 1fr auto;gap:6px;min-width:0;height:100%;min-height:0;overflow:hidden;",
    controls: "display:flex;gap:6px;align-items:center;",
    metaBar: "display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:11px;opacity:0.75;padding:2px 6px;background:rgba(0,0,0,0.16);border-radius:3px;",
    relGrid: "display:grid;grid-template-columns:1fr 1fr;gap:6px;",
    dropZone: "border:1px dashed var(--color-border-light-tertiary);border-radius:4px;padding:4px 6px;background:rgba(0,0,0,0.12);min-height:46px;max-height:74px;overflow-y:auto;display:flex;flex-direction:column;gap:3px;",
    dropHeader: "font-size:10px;font-weight:bold;opacity:0.75;display:flex;align-items:center;gap:4px;",
    chipWrap: "display:flex;flex-wrap:wrap;gap:4px;align-items:center;",
    chip: "display:inline-flex;align-items:center;gap:4px;font-size:11px;padding:1px 6px;border-radius:3px;background:rgba(255,255,255,0.1);border:1px solid rgba(255,255,255,0.14);max-width:100%;cursor:pointer;",
    chipText: "white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:165px;",
    chipUnlink: "opacity:0.65;cursor:pointer;padding-left:2px;",
    topBtn: "flex:0 0 auto;width:auto;font-size:11px;padding:2px 7px;",
    editorBox: "min-height:0;width:100%;border:1px solid var(--color-border-light-tertiary);border-radius:4px;padding:6px;overflow-y:auto;word-break:break-word;display:flex;flex-direction:column;"
};

const savedToBadge = fmt(CONFIG.labels.savedToUser, { user: game.user.name });

const sortOptionsHtml = Object.entries(CONFIG.labels.sortOptions)
    .map(([val, label]) => `<option value="${escapeAttr(val)}">${escapeAttr(label)}</option>`)
    .join("");

const statusOptionsHtml = Object.entries(CONFIG.statuses)
    .map(([val, def]) => `<option value="${escapeAttr(val)}">${escapeAttr(def.label)}</option>`)
    .join("");

const content = `
<div id="ccs-wrap" style="${S.wrap}">
  <div style="${S.left}">
    <div style="${S.filterRow}">
      <select id="ccs-cat-filter" style="flex:1;min-width:0;"></select>
      <input id="ccs-search" type="text" placeholder="${escapeAttr(CONFIG.labels.searchPlaceholder)}" style="width:110px;flex:0 0 auto;" />
    </div>
    <div style="${S.sortRow}">
      <label for="ccs-sort-sel" style="opacity:0.75;flex:0 0 auto;"><strong>${escapeAttr(CONFIG.labels.sortLabel)}</strong></label>
      <select id="ccs-sort-sel" style="flex:1;min-width:0;font-size:11px;height:24px;">${sortOptionsHtml}</select>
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
        <button type="button" id="ccs-palette-btn" style="${S.topBtn}" title="${escapeAttr(CONFIG.buttons.palette.title)}">
          <i class="${escapeAttr(CONFIG.buttons.palette.icon)}"></i> ${escapeAttr(CONFIG.buttons.palette.label)}
        </button>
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
      <label for="ccs-status-sel" style="font-size:12px;flex:0 0 auto;margin-left:4px;"><strong>${escapeAttr(CONFIG.labels.statusLabel)}</strong></label>
      <select id="ccs-status-sel" style="width:125px;flex:0 0 auto;">${statusOptionsHtml}</select>
    </div>

    <div style="${S.controls}">
      <label for="ccs-title-inp" style="font-size:12px;width:68px;flex:0 0 auto;"><strong>${escapeAttr(CONFIG.labels.titleLabel)}</strong></label>
      <input id="ccs-title-inp" type="text" placeholder="${escapeAttr(CONFIG.labels.titlePlaceholder)}" style="flex:1;min-width:0;" />
    </div>

    <div style="${S.metaBar}">
      <span><i class="${escapeAttr(CONFIG.icons.clock)}"></i> <strong>${escapeAttr(CONFIG.labels.createdLabel)}</strong> <span id="ccs-created-val">${escapeAttr(CONFIG.labels.noTimestamp)}</span></span>
      <span><i class="${escapeAttr(CONFIG.icons.clock)}"></i> <strong>${escapeAttr(CONFIG.labels.modifiedLabel)}</strong> <span id="ccs-modified-val">${escapeAttr(CONFIG.labels.noTimestamp)}</span></span>
    </div>

    <div style="${S.relGrid}">
      <div id="ccs-parents-zone" style="${S.dropZone}">
        <div style="${S.dropHeader}"><i class="${escapeAttr(CONFIG.icons.parentLink)}"></i> ${escapeAttr(CONFIG.labels.parentsLabel)}</div>
        <div id="ccs-parents-chips" style="${S.chipWrap}"></div>
      </div>
      <div id="ccs-children-zone" style="${S.dropZone}">
        <div style="${S.dropHeader}"><i class="${escapeAttr(CONFIG.icons.childLink)}"></i> ${escapeAttr(CONFIG.labels.childrenLabel)}</div>
        <div id="ccs-children-chips" style="${S.chipWrap}"></div>
      </div>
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
let paletteResizeObserver = null;
let selectionChangeHandler = null;
let controlTokenHookId = null;
let searchTimer = null;

await foundry.applications.api.DialogV2.wait({
    window: { title: CONFIG.window.title, icon: CONFIG.window.icon, resizable: true },
    position: { width: CONFIG.window.width, height: CONFIG.window.height },
    content,
    buttons: [
        { action: "close", label: CONFIG.buttons.close.label, icon: CONFIG.buttons.close.icon }
    ],
    render: (ev, dlg) => {
        globalThis.__ccsDialog = dlg;

        const el = dlg.element;
        const wrapEl = el.querySelector("#ccs-wrap");
        const headerEl = el.querySelector(".window-header");
        const footerEl = el.querySelector(".form-footer, footer");

        const syncWrapHeight = () => {
            if (!el.isConnected || !wrapEl) return;
            const totalH = el.clientHeight;
            const headerH = headerEl?.offsetHeight ?? 36;
            const footerH = footerEl?.offsetHeight ?? 44;
            const targetH = Math.max(380, totalH - headerH - footerH - 36);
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
        const sortSel = el.querySelector("#ccs-sort-sel");
        const catSel = el.querySelector("#ccs-cat-sel");
        const catNew = el.querySelector("#ccs-cat-new");
        const statusSel = el.querySelector("#ccs-status-sel");
        const titleInp = el.querySelector("#ccs-title-inp");
        const createdValEl = el.querySelector("#ccs-created-val");
        const modifiedValEl = el.querySelector("#ccs-modified-val");
        const parentsZone = el.querySelector("#ccs-parents-zone");
        const parentsChips = el.querySelector("#ccs-parents-chips");
        const childrenZone = el.querySelector("#ccs-children-zone");
        const childrenChips = el.querySelector("#ccs-children-chips");
        const editorBox = el.querySelector("#ccs-editor-box");
        const paletteBtn = el.querySelector("#ccs-palette-btn");
        const talkBtn = el.querySelector("#ccs-talk-btn");
        const updateBtn = el.querySelector("#ccs-update-btn");
        const addBtn = el.querySelector("#ccs-add-btn");
        const delBtn = el.querySelector("#ccs-del-btn");
        const importBtn = el.querySelector("#ccs-import-btn");
        const exportBtn = el.querySelector("#ccs-export-btn");
        const resetBtn = el.querySelector("#ccs-reset-btn");

        // Track the last cursor Range inside ProseMirror so clicking buttons in the popout palette
        // inserts at the exact cursor position even after the popout window steals focus.
        let savedEditorRange = null;

        const getProseMirrorSurface = () => {
            const pm = editorBox.querySelector("#ccs-editor");
            if (!pm) return null;
            return pm.querySelector(".ProseMirror[contenteditable='true']")
                ?? pm.shadowRoot?.querySelector(".ProseMirror[contenteditable='true']")
                ?? pm.querySelector("[contenteditable='true']");
        };

        const captureEditorSelection = () => {
            const surface = getProseMirrorSurface();
            if (!surface) return;
            const sel = document.getSelection();
            if (sel && sel.rangeCount > 0) {
                const range = sel.getRangeAt(0);
                if (surface.contains(range.commonAncestorContainer)) {
                    savedEditorRange = range.cloneRange();
                }
            }
        };

        if (selectionChangeHandler) document.removeEventListener("selectionchange", selectionChangeHandler);
        selectionChangeHandler = captureEditorSelection;
        document.addEventListener("selectionchange", selectionChangeHandler);

        const setMetadataDisplay = (entry) => {
            createdValEl.textContent = formatDisplayDate(entry?.created);
            modifiedValEl.textContent = formatDisplayDate(entry?.modified);
        };

        const setEditorHtml = (rawHtml) => {
            const html = toHtml(rawHtml);
            savedEditorRange = null;
            editorBox.innerHTML = "";
            const pm = document.createElement("prose-mirror");
            pm.id = "ccs-editor";
            pm.setAttribute("name", "snippet");
            pm.setAttribute("toggled", "false");
            pm.setAttribute("compact", "true");
            pm.setAttribute("value", html);
            pm.value = html;
            pm.style.cssText = "flex:1;width:100%;min-height:130px;display:flex;flex-direction:column;white-space:pre-wrap;word-break:break-word;";
            pm.addEventListener("keyup", captureEditorSelection);
            pm.addEventListener("mouseup", captureEditorSelection);
            pm.addEventListener("focusout", captureEditorSelection);
            editorBox.appendChild(pm);
        };

        const getEditorHtml = () => {
            const pm = editorBox.querySelector("#ccs-editor");
            return pm?.value?.trim() ?? "";
        };

        /**
         * Inserts either plain text (unicode symbol) or rich HTML (template snippet) at the
         * last recorded cursor position inside the main ProseMirror editor.
         */
        const insertIntoEditorAtCursor = ({ text = "", html = "" }) => {
            const pm = editorBox.querySelector("#ccs-editor");
            if (!pm) {
                ui.notifications.warn(CONFIG.notifications.paletteEditorUnavailable);
                return false;
            }

            const surface = getProseMirrorSurface();
            if (!surface) {
                const current = getEditorHtml();
                const addition = html || escapeAttr(text);
                pm.value = `${current}${addition}`;
                pm.dispatchEvent(new Event("change", { bubbles: true }));
                return true;
            }

            surface.focus({ preventScroll: true });
            const sel = document.getSelection();
            sel.removeAllRanges();

            if (savedEditorRange && surface.contains(savedEditorRange.commonAncestorContainer)) {
                sel.addRange(savedEditorRange);
            } else {
                const fallbackRange = document.createRange();
                fallbackRange.selectNodeContents(surface);
                fallbackRange.collapse(false);
                sel.addRange(fallbackRange);
            }

            if (text) {
                if (!document.execCommand("insertText", false, text)) {
                    const r = sel.getRangeAt(0);
                    r.deleteContents();
                    const tn = document.createTextNode(text);
                    r.insertNode(tn);
                    r.setStartAfter(tn);
                    r.collapse(true);
                    sel.removeAllRanges();
                    sel.addRange(r);
                    surface.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
                }
            } else if (html) {
                // Dispatch a synthetic paste event so ProseMirror's own DOMParser schema parses tables,
                // blockquotes, lists, and inline styles cleanly into its document model & undo stack.
                let handled = false;
                try {
                    const dt = new DataTransfer();
                    dt.setData("text/html", html);
                    dt.setData("text/plain", stripHtml(html));
                    const pasteEv = new ClipboardEvent("paste", {
                        clipboardData: dt,
                        bubbles: true,
                        cancelable: true
                    });
                    surface.dispatchEvent(pasteEv);
                    handled = pasteEv.defaultPrevented;
                } catch {
                    handled = false;
                }

                if (!handled) {
                    document.execCommand("insertHTML", false, html);
                }
            }

            captureEditorSelection();
            return true;
        };

        const clearEditorState = () => {
            selected = { cat: "", idx: -1 };
            titleInp.value = "";
            statusSel.value = "none";
            setMetadataDisplay(null);
            renderRelations(null);
            setEditorHtml("");
        };

        /**
- Saves the whole library (plus __palette) in ONE atomic update. Returns false (and warns) on failure
- so callers keep the in-memory state and the user can still export it.
         */
        const persist = async (msg) => {
            pruneParents();
            for (const [k, v] of Object.entries(snippets)) {
                if (k === PALETTE_FLAG_SECTION || !v.length) delete snippets[k];
            }
            try {
                await writeFlag(FLAG_KEY, buildFlagPayload(snippets, paletteData));
            } catch (err) {
                console.error("Character Snippets | save failed", err);
                ui.notifications.error(CONFIG.notifications.saveFailed);
                return false;
            }
            if (msg) ui.notifications.info(msg);
            return true;
        };

        /** One-slot backup, used before Replace / Reset. */
        const backupLibrary = async (reason) => {
            try {
                await writeFlag(BACKUP_KEY, {
                    savedAt: new Date().toISOString(),
                    reason,
                    data: foundry.utils.deepClone(buildFlagPayload(snippets, paletteData))
                });
            } catch (err) {
                console.warn("Character Snippets | Could not write backup", err);
            }
        };

        const syncCategoryDropdowns = () => {
            const cats = Object.keys(snippets);
            const prevFilter = filterSel.value || "__all__";
            const prevCat = catSel.value;

            filterSel.innerHTML = `<option value="__all__">${escapeAttr(CONFIG.labels.allCategories)}</option>` +
                cats.map(c => `<option value="${escapeAttr(c)}">${escapeAttr(c)}</option>`).join("");
            filterSel.value = cats.includes(prevFilter) ? prevFilter : "__all__";

            catSel.innerHTML = cats.map(c => `<option value="${escapeAttr(c)}">${escapeAttr(c)}</option>`).join("") +
                `<option value="__new__">${escapeAttr(CONFIG.labels.newCategoryOption)}</option>`;
            if (selected.cat && cats.includes(selected.cat)) {
                catSel.value = selected.cat;
            } else if (cats.includes(prevCat)) {
                catSel.value = prevCat;
            }
            // With an empty library the only option is "__new__": the name field must be visible.
            catNew.style.display = catSel.value === "__new__" ? "block" : "none";
        };

        const renderRelations = (entry) => {
            parentsChips.innerHTML = "";
            childrenChips.innerHTML = "";

            if (!entry) {
                parentsChips.innerHTML = `<span style="font-size:11px;opacity:0.45;">${escapeAttr(CONFIG.labels.parentsDropHint)}</span>`;
                childrenChips.innerHTML = `<span style="font-size:11px;opacity:0.45;">${escapeAttr(CONFIG.labels.childrenDropHint)}</span>`;
                return;
            }

            const { byId, childrenById } = buildIndex();
            const parentNodes = (entry.parents ?? [])
                .map(pid => byId.get(pid))
                .filter(Boolean);
            const childNodes = childrenById.get(entry.id) ?? [];

            const makeChip = (node, onUnlink) => {
                const st = normalizeStatus(node.entry.status);
                const stDef = CONFIG.statuses[st];
                const dotHtml = st !== "none"
                    ? `<span style="${S.statusDot}background:${stDef.color};" title="${escapeAttr(stDef.label)}"></span>`
                    : "";

                const chip = document.createElement("span");
                chip.style.cssText = S.chip;
                chip.title = `${node.entry.title} [${stDef.label}] (${node.cat}) — ${CONFIG.labels.jumpTooltip}`;
                chip.innerHTML = `
                    ${dotHtml}
                    <span style="${S.chipText}">${escapeAttr(node.entry.title)}</span>
                    <i class="${escapeAttr(CONFIG.icons.miniDelete)}" data-unlink="1" style="${S.chipUnlink}" title="${escapeAttr(CONFIG.labels.unlinkTooltip)}"></i>
                `;
                chip.addEventListener("click", (e) => {
                    if (e.target.dataset.unlink) return;
                    selectEntry(node.cat, node.idx);
                });
                const unlinkIcon = chip.querySelector("[data-unlink]");
                unlinkIcon.addEventListener("mouseenter", () => { unlinkIcon.style.opacity = "1"; unlinkIcon.style.color = "#ff5555"; });
                unlinkIcon.addEventListener("mouseleave", () => { unlinkIcon.style.opacity = "0.65"; unlinkIcon.style.color = ""; });
                unlinkIcon.addEventListener("click", async (e) => {
                    e.stopPropagation();
                    await onUnlink();
                });
                return chip;
            };

            if (!parentNodes.length) {
                parentsChips.innerHTML = `<span style="font-size:11px;opacity:0.45;">${escapeAttr(CONFIG.labels.parentsDropHint)}</span>`;
            } else {
                for (const pNode of parentNodes) {
                    parentsChips.appendChild(makeChip(pNode, async () => {
                        entry.parents = entry.parents.filter(id => id !== pNode.entry.id);
                        await persist(CONFIG.notifications.linkedUpdated);
                        renderRelations(entry);
                        renderList();
                    }));
                }
            }

            if (!childNodes.length) {
                childrenChips.innerHTML = `<span style="font-size:11px;opacity:0.45;">${escapeAttr(CONFIG.labels.childrenDropHint)}</span>`;
            } else {
                for (const cNode of childNodes) {
                    childrenChips.appendChild(makeChip(cNode, async () => {
                        cNode.entry.parents = (cNode.entry.parents ?? []).filter(id => id !== entry.id);
                        await persist(CONFIG.notifications.linkedUpdated);
                        renderRelations(entry);
                        renderList();
                    }));
                }
            }
        };

        const selectEntry = (cat, idx) => {
            selected = { cat, idx };
            const entry = snippets[cat]?.[idx] ?? null;
            titleInp.value = entry?.title ?? "";
            statusSel.value = normalizeStatus(entry?.status);
            setMetadataDisplay(entry);
            renderRelations(entry);
            setEditorHtml(entry?.content ?? "");
            if (cat && Object.keys(snippets).includes(cat)) {
                catSel.value = cat;
                catNew.style.display = "none";
            }
            renderList();
        };

        const confirmAndDelete = async (cat, idx, skipConfirm = false) => {
            const entry = snippets[cat]?.[idx];
            if (!entry) return;

            if (!skipConfirm) {
                const ok = await foundry.applications.api.DialogV2.confirm({
                    window: { title: CONFIG.labels.deleteConfirmTitle },
                    content: fmt(CONFIG.labels.deleteConfirmBody, {
                        title: escapeAttr(entry.title || deriveTitle(entry.content)),
                        category: escapeAttr(cat)
                    }),
                    rejectClose: false
                });
                if (!ok) return;
            }

            // The confirm dialog is async: re-resolve the entry by ID in case the list changed meanwhile.
            const loc = locateById(entry.id);
            if (!loc) return;

            const deletedTitle = entry.title || deriveTitle(entry.content);
            const selId = currentSelectedId();
            snippets[loc.cat].splice(loc.idx, 1);

            if (selId === entry.id) {
                clearEditorState();
            } else {
                restoreSelection(selId);
            }

            await persist(fmt(CONFIG.notifications.deleted, { title: deletedTitle }));
            syncCategoryDropdowns();
            const activeEntry = selected.cat && selected.idx >= 0 ? snippets[selected.cat]?.[selected.idx] : null;
            renderRelations(activeEntry);
            renderList();
        };

        const sortItems = (items, sortMode) => {
            if (sortMode === "manual") return items;
            const copy = [...items];
            const toMs = (iso) => {
                const t = Date.parse(iso ?? "");
                return Number.isNaN(t) ? 0 : t;
            };
            copy.sort((a, b) => {
                if (sortMode === "alphaAsc") return a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: "base" });
                if (sortMode === "alphaDesc") return b.title.localeCompare(a.title, undefined, { numeric: true, sensitivity: "base" });
                if (sortMode === "modifiedDesc") return toMs(b.entry.modified) - toMs(a.entry.modified);
                if (sortMode === "modifiedAsc") return toMs(a.entry.modified) - toMs(b.entry.modified);
                if (sortMode === "createdDesc") return toMs(b.entry.created) - toMs(a.entry.created);
                if (sortMode === "createdAsc") return toMs(a.entry.created) - toMs(b.entry.created);
                return 0;
            });
            return copy;
        };

        /** Moves an entry (by ID) to a category, optionally before/after a reference entry. */
        const moveEntry = async (movedId, targetCat, refEntry = null, insertAfter = false) => {
            const srcLoc = locateById(movedId);
            if (!srcLoc || !snippets[targetCat]) return;
            if (refEntry && refEntry.id === movedId) return;

            const selId = currentSelectedId();
            const [moved] = snippets[srcLoc.cat].splice(srcLoc.idx, 1);

            let targetIdx = refEntry ? snippets[targetCat].indexOf(refEntry) : -1;
            if (targetIdx < 0) {
                targetIdx = snippets[targetCat].length;
            } else if (insertAfter) {
                targetIdx++;
            }
            snippets[targetCat].splice(targetIdx, 0, moved);

            // Keep whatever the editor currently shows selected, wherever it ended up.
            restoreSelection(selId);
            await persist(null);
            syncCategoryDropdowns();
            renderList();
        };

        const renderList = () => {
            const activeFilter = filterSel.value;
            const query = searchInp.value.trim().toLowerCase();
            const sortMode = sortSel.value || "manual";
            const isManualSort = sortMode === "manual";
            const { childrenById } = buildIndex();
            const prevScroll = listEl.scrollTop;
            listEl.innerHTML = "";

            for (const [cat, entries] of Object.entries(snippets)) {
                if (activeFilter !== "__all__" && activeFilter !== cat) continue;

                const filtered = entries
                    .map((entry, idx) => {
                        const stKey = normalizeStatus(entry.status);
                        const stLabel = CONFIG.statuses[stKey]?.label ?? "";
                        return {
                            entry,
                            idx,
                            title: entry.title || deriveTitle(entry.content),
                            plain: getPlain(entry),
                            stKey,
                            stLabel
                        };
                    })
                    .filter(item =>
                        !query ||
                        item.title.toLowerCase().includes(query) ||
                        item.plain.toLowerCase().includes(query) ||
                        item.stLabel.toLowerCase().includes(query) ||
                        cat.toLowerCase().includes(query)
                    );

                if (!filtered.length && query) continue;
                const matching = sortItems(filtered, sortMode);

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
                    const movedId = dragState.id;
                    dragState = null;
                    await moveEntry(movedId, cat);
                });
                group.appendChild(hdr);

                for (const { entry, idx, title, plain, stKey, stLabel } of matching) {
                    const isActive = selected.cat === cat && selected.idx === idx;
                    const pCount = entry.parents?.length ?? 0;
                    const cCount = childrenById.get(entry.id)?.length ?? 0;
                    const stDef = CONFIG.statuses[stKey];

                    const dotHtml = stKey !== "none"
                        ? `<span style="${S.statusDot}background:${stDef.color};" title="Status: ${escapeAttr(stLabel)}"></span>`
                        : "";

                    const badges = [
                        pCount ? `<span style="${S.relBadge}" title="${pCount} predecessor(s)">↑${pCount}</span>` : "",
                        cCount ? `<span style="${S.relBadge}" title="${cCount} sub-entry/ies">↓${cCount}</span>` : ""
                    ].join("");

                    const statusLine = stKey !== "none" ? `Status: ${stLabel} | ` : "";
                    const dateInfo = `${statusLine}Created: ${formatDisplayDate(entry.created)} | Modified: ${formatDisplayDate(entry.modified)}`;
                    const tooltip = plain && plain !== title
                        ? `${title}\n${dateInfo}\n\n${plain}`
                        : `${title}\n${dateInfo}`;

                    const row = document.createElement("div");
                    row.draggable = true;
                    row.style.cssText = S.itemBase + (isActive ? S.itemActive : "");
                    const gripStyle = isManualSort ? S.grip : `${S.grip}opacity:0.35;`;
                    const gripTitle = isManualSort ? CONFIG.tooltips.dragGrip : CONFIG.labels.dragLinkOnlyHint;

                    row.innerHTML = `
                        <i class="${escapeAttr(CONFIG.icons.dragGrip)}" style="${gripStyle}" title="${escapeAttr(gripTitle)}"></i>
                        ${dotHtml}
                        <span style="${S.text}" title="${escapeAttr(tooltip)}">${escapeAttr(title)}</span>
                        ${badges}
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
                        await confirmAndDelete(cat, idx, e.shiftKey);
                    });

                    row.addEventListener("dragstart", e => {
                        dragState = { id: entry.id };
                        e.dataTransfer.effectAllowed = "all";
                        // Firefox only starts a drag when data is set.
                        e.dataTransfer.setData("text/plain", entry.id);
                    });
                    row.addEventListener("dragend", () => {
                        dragState = null;
                    });

                    if (isManualSort) {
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
                            const movedId = dragState.id;
                            dragState = null;
                            await moveEntry(movedId, cat, entry, insertAfter);
                        });
                    }

                    group.appendChild(row);
                }

                listEl.appendChild(group);
            }

            listEl.scrollTop = prevScroll;
        };

        const bindRelationDropZone = (zoneEl, mode) => {
            zoneEl.addEventListener("dragover", e => {
                e.preventDefault();
                zoneEl.style.outline = "2px dashed var(--color-border-highlight)";
                zoneEl.style.background = "rgba(255,140,0,0.12)";
            });
            zoneEl.addEventListener("dragleave", () => {
                zoneEl.style.outline = "";
                zoneEl.style.background = "rgba(0,0,0,0.12)";
            });
            zoneEl.addEventListener("drop", async e => {
                e.preventDefault();
                zoneEl.style.outline = "";
                zoneEl.style.background = "rgba(0,0,0,0.12)";
                if (!dragState) return;

                const draggedLoc = locateById(dragState.id);
                dragState = null;
                const draggedNode = draggedLoc ? snippets[draggedLoc.cat]?.[draggedLoc.idx] : null;
                if (!draggedNode) return;

                const currentEntry = (selected.cat && selected.idx >= 0)
                    ? snippets[selected.cat]?.[selected.idx]
                    : null;

                if (!currentEntry) {
                    return ui.notifications.warn(CONFIG.notifications.selectFirstToLink);
                }
                if (draggedNode.id === currentEntry.id) {
                    return ui.notifications.warn(CONFIG.notifications.cannotLinkSelf);
                }

                const { byId } = buildIndex();

                if (mode === "parents") {
                    if ((currentEntry.parents ?? []).includes(draggedNode.id)) {
                        return ui.notifications.info(CONFIG.notifications.alreadyLinked);
                    }
                    if (isAncestorOf(currentEntry.id, draggedNode.id, byId)) {
                        return ui.notifications.warn(CONFIG.notifications.cycleBlocked);
                    }
                    currentEntry.parents = [...(currentEntry.parents ?? []), draggedNode.id];
                } else {
                    if ((draggedNode.parents ?? []).includes(currentEntry.id)) {
                        return ui.notifications.info(CONFIG.notifications.alreadyLinked);
                    }
                    if (isAncestorOf(draggedNode.id, currentEntry.id, byId)) {
                        return ui.notifications.warn(CONFIG.notifications.cycleBlocked);
                    }
                    draggedNode.parents = [...(draggedNode.parents ?? []), currentEntry.id];
                }

                await persist(CONFIG.notifications.linkedUpdated);
                renderRelations(currentEntry);
                renderList();
            });
        };

        bindRelationDropZone(parentsZone, "parents");
        bindRelationDropZone(childrenZone, "children");

        const getTargetCategory = () => {
            if (catSel.value === "__new__") {
                const name = sanitizeCategoryName(catNew.value);
                if (!name) return null;
                if (!snippets[name]) snippets[name] = [];
                return name;
            }
            return catSel.value;
        };

        /**
         * Popout DialogV2 for Unicode / quick symbol buttons and editable, cloneable,
         * drag-and-drop sortable categorized HTML templates.
         */
        let refreshOpenPaletteDialog = null;

        const openInsertPaletteDialog = () => {
            const existingPal = globalThis.__ccsInsertDialog;
            if (existingPal?.rendered) {
                existingPal.bringToFront?.();
                return;
            }

            let editingSymbols = false;
            let editingSnippetState = null; // null | { mode: "new" | "edit", origCat, id }
            let palDragState = null; // { type: "sym", id } | { type: "tplCat", cat } | { type: "tplItem", cat, id }

            const mainPos = dlg.position ?? {};
            const palLeft = typeof mainPos.left === "number"
                ? Math.min(Math.max(12, mainPos.left + (mainPos.width ?? CONFIG.window.width) + 10), Math.max(12, window.innerWidth - CONFIG.paletteWindow.width - 12))
                : undefined;
            const palTop = typeof mainPos.top === "number" ? mainPos.top : undefined;

            const palContent = `
<div id="ccs-pal-wrap" style="display:grid;grid-template-rows:auto auto 1fr;gap:8px;height:570px;overflow:hidden;">
  <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
    <span style="font-size:11px;opacity:0.75;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeAttr(CONFIG.labels.paletteHint)}</span>
    <button type="button" id="ccs-pal-reset" style="${S.topBtn}" title="Reset symbols &amp; templates to defaults">
      <i class="${escapeAttr(CONFIG.buttons.reset.icon)}"></i> ${escapeAttr(CONFIG.buttons.reset.label)}
    </button>
  </div>

  <div style="border:1px solid var(--color-border-light-tertiary);border-radius:4px;padding:6px;background:rgba(0,0,0,0.14);display:flex;flex-direction:column;gap:6px;">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
      <strong style="font-size:12px;">${escapeAttr(CONFIG.labels.paletteSymbolsHeading)}</strong>
      <button type="button" id="ccs-pal-sym-toggle" style="${S.topBtn}">
        <i class="fa-solid fa-pen"></i> Edit Symbols
      </button>
    </div>
    <div id="ccs-pal-sym-grid" style="display:flex;flex-wrap:wrap;gap:4px;"></div>
    <div id="ccs-pal-sym-editor" style="display:none;flex-direction:column;gap:5px;border-top:1px solid rgba(255,255,255,0.1);padding-top:6px;">
      <div id="ccs-pal-sym-edit-list" style="display:flex;flex-direction:column;gap:4px;max-height:135px;overflow-y:auto;padding-right:2px;"></div>
      <div style="display:flex;gap:4px;align-items:center;">
        <input type="text" id="ccs-pal-sym-new-char" placeholder="${escapeAttr(CONFIG.labels.paletteSymbolCharPlaceholder)}" style="width:92px;flex:0 0 auto;font-size:12px;" />
        <input type="text" id="ccs-pal-sym-new-label" placeholder="${escapeAttr(CONFIG.labels.paletteSymbolLabelPlaceholder)}" style="flex:1;min-width:0;font-size:12px;" />
        <button type="button" id="ccs-pal-sym-add" style="${S.topBtn}"><i class="fa-solid fa-plus"></i> Add</button>
      </div>
    </div>
  </div>

  <div style="border:1px solid var(--color-border-light-tertiary);border-radius:4px;padding:6px;background:rgba(0,0,0,0.14);display:grid;grid-template-rows:auto auto 1fr;gap:6px;min-height:0;overflow:hidden;">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
      <strong style="font-size:12px;">${escapeAttr(CONFIG.labels.paletteSnippetsHeading)}</strong>
      <button type="button" id="ccs-pal-tpl-new-btn" style="${S.topBtn}">
        <i class="fa-solid fa-plus"></i> New Template
      </button>
    </div>

    <div id="ccs-pal-tpl-form" style="display:none;flex-direction:column;gap:5px;padding:6px;border:1px solid var(--color-border-highlight);border-radius:4px;background:rgba(0,0,0,0.24);">
      <div style="display:flex;gap:4px;align-items:center;">
        <select id="ccs-pal-tpl-cat" style="flex:1;min-width:0;font-size:11px;"></select>
        <input type="text" id="ccs-pal-tpl-cat-new" placeholder="${escapeAttr(CONFIG.labels.newCategoryPlaceholder)}" style="flex:1;min-width:0;font-size:11px;display:none;" />
      </div>
      <input type="text" id="ccs-pal-tpl-title" placeholder="${escapeAttr(CONFIG.labels.paletteSnippetTitlePlaceholder)}" style="font-size:12px;" />
      <textarea id="ccs-pal-tpl-html" rows="4" placeholder="${escapeAttr(CONFIG.labels.paletteSnippetHtmlPlaceholder)}" style="font-family:monospace;font-size:11px;resize:vertical;min-height:68px;"></textarea>
      <div style="display:flex;justify-content:flex-end;gap:4px;">
        <button type="button" id="ccs-pal-tpl-cancel" style="${S.topBtn}">Cancel</button>
        <button type="button" id="ccs-pal-tpl-save" style="${S.topBtn}font-weight:bold;"><i class="fa-solid fa-check"></i> Save Template</button>
      </div>
    </div>

    <div id="ccs-pal-tpl-list" style="overflow-y:auto;display:flex;flex-direction:column;gap:6px;min-height:0;padding-right:2px;"></div>
  </div>
</div>`;

            foundry.applications.api.DialogV2.wait({
                window: {
                    title: CONFIG.paletteWindow.title,
                    icon: CONFIG.paletteWindow.icon,
                    resizable: true
                },
                position: {
                    width: CONFIG.paletteWindow.width,
                    height: CONFIG.paletteWindow.height,
                    ...(palLeft !== undefined ? { left: palLeft } : {}),
                    ...(palTop !== undefined ? { top: palTop } : {})
                },
                content: palContent,
                buttons: [
                    { action: "close", label: CONFIG.buttons.close.label, icon: CONFIG.buttons.close.icon }
                ],
                render: (pEv, pDlg) => {
                    globalThis.__ccsInsertDialog = pDlg;
                    const pEl = pDlg.element;
                    const pWrap = pEl.querySelector("#ccs-pal-wrap");
                    const pHeader = pEl.querySelector(".window-header");
                    const pFooter = pEl.querySelector(".form-footer, footer");

                    const syncPalHeight = () => {
                        if (!pEl.isConnected || !pWrap) return;
                        const totalH = pEl.clientHeight;
                        const headerH = pHeader?.offsetHeight ?? 36;
                        const footerH = pFooter?.offsetHeight ?? 44;
                        pWrap.style.height = `${Math.max(320, totalH - headerH - footerH - 36)}px`;
                    };
                    syncPalHeight();
                    paletteResizeObserver?.disconnect();
                    paletteResizeObserver = new ResizeObserver(syncPalHeight);
                    paletteResizeObserver.observe(pEl);

                    const symGrid = pEl.querySelector("#ccs-pal-sym-grid");
                    const symToggleBtn = pEl.querySelector("#ccs-pal-sym-toggle");
                    const symEditor = pEl.querySelector("#ccs-pal-sym-editor");
                    const symEditList = pEl.querySelector("#ccs-pal-sym-edit-list");
                    const symNewChar = pEl.querySelector("#ccs-pal-sym-new-char");
                    const symNewLabel = pEl.querySelector("#ccs-pal-sym-new-label");
                    const symAddBtn = pEl.querySelector("#ccs-pal-sym-add");

                    const tplNewBtn = pEl.querySelector("#ccs-pal-tpl-new-btn");
                    const tplForm = pEl.querySelector("#ccs-pal-tpl-form");
                    const tplCatSel = pEl.querySelector("#ccs-pal-tpl-cat");
                    const tplCatNew = pEl.querySelector("#ccs-pal-tpl-cat-new");
                    const tplTitleInp = pEl.querySelector("#ccs-pal-tpl-title");
                    const tplHtmlInp = pEl.querySelector("#ccs-pal-tpl-html");
                    const tplCancelBtn = pEl.querySelector("#ccs-pal-tpl-cancel");
                    const tplSaveBtn = pEl.querySelector("#ccs-pal-tpl-save");
                    const tplList = pEl.querySelector("#ccs-pal-tpl-list");
                    const palResetBtn = pEl.querySelector("#ccs-pal-reset");

                    // Keep editor focus intact when clicking insert buttons inside the popout.
                    const preventFocusSteal = (elBtn) => {
                        elBtn.addEventListener("mousedown", (e) => e.preventDefault());
                    };

                    const movePaletteSymbol = async (movedId, targetId, insertAfter = false) => {
                        if (!movedId || !targetId || movedId === targetId) return;
                        const srcIdx = paletteData.symbols.findIndex(s => s.id === movedId);
                        if (srcIdx < 0) return;
                        const [moved] = paletteData.symbols.splice(srcIdx, 1);
                        let targetIdx = paletteData.symbols.findIndex(s => s.id === targetId);
                        if (targetIdx < 0) {
                            targetIdx = paletteData.symbols.length;
                        } else if (insertAfter) {
                            targetIdx++;
                        }
                        paletteData.symbols.splice(targetIdx, 0, moved);
                        await persist(null);
                        renderSymbols();
                    };

                    const movePaletteCategory = async (movedCat, targetCat, insertAfter = false) => {
                        if (!movedCat || !targetCat || movedCat === targetCat) return;
                        const entries = Object.entries(paletteData.snippets);
                        const srcIdx = entries.findIndex(([c]) => c === movedCat);
                        if (srcIdx < 0) return;
                        const [movedPair] = entries.splice(srcIdx, 1);
                        let targetIdx = entries.findIndex(([c]) => c === targetCat);
                        if (targetIdx < 0) {
                            targetIdx = entries.length;
                        } else if (insertAfter) {
                            targetIdx++;
                        }
                        entries.splice(targetIdx, 0, movedPair);
                        paletteData.snippets = Object.fromEntries(entries);
                        await persist(null);
                        renderTemplates();
                    };

                    const movePaletteTemplate = async (srcCat, movedId, targetCat, refId = null, insertAfter = false) => {
                        const srcArr = paletteData.snippets[srcCat];
                        const targetArr = paletteData.snippets[targetCat];
                        if (!srcArr || !targetArr || !movedId || movedId === refId) return;
                        const srcIdx = srcArr.findIndex(t => t.id === movedId);
                        if (srcIdx < 0) return;
                        const [moved] = srcArr.splice(srcIdx, 1);

                        let targetIdx = refId ? targetArr.findIndex(t => t.id === refId) : -1;
                        if (targetIdx < 0) {
                            targetIdx = targetArr.length;
                        } else if (insertAfter) {
                            targetIdx++;
                        }
                        targetArr.splice(targetIdx, 0, moved);

                        if (!srcArr.length && srcCat !== targetCat) {
                            delete paletteData.snippets[srcCat];
                        }
                        await persist(null);
                        renderTemplates();
                    };

                    const renderSymbols = () => {
                        symGrid.innerHTML = "";
                        for (const sym of paletteData.symbols) {
                            // Use <span role="button"> instead of <button> so Chromium/Foundry never swallows
                            // HTML5 drag-and-drop initiation on click-and-hold while keeping click-to-insert crisp.
                            const chipBtn = document.createElement("span");
                            chipBtn.setAttribute("role", "button");
                            chipBtn.tabIndex = 0;
                            chipBtn.draggable = true;
                            chipBtn.style.cssText = "flex:0 0 auto;min-width:32px;height:28px;padding:0 7px;font-size:14px;line-height:1;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;user-select:none;border-radius:4px;border:1px solid var(--color-border-light-tertiary);background:rgba(255,255,255,0.08);transition:background 0.1s ease;";
                            chipBtn.title = `${sym.label} (${sym.char}) — Click to insert, hold & drag to reorder`;
                            chipBtn.textContent = sym.char;

                            let didDrag = false;

                            chipBtn.addEventListener("mouseenter", () => {
                                if (!palDragState) chipBtn.style.background = "rgba(255,255,255,0.16)";
                            });
                            chipBtn.addEventListener("mouseleave", () => {
                                chipBtn.style.background = "rgba(255,255,255,0.08)";
                            });

                            chipBtn.addEventListener("click", (e) => {
                                if (didDrag) {
                                    didDrag = false;
                                    return;
                                }
                                e.preventDefault();
                                insertIntoEditorAtCursor({ text: sym.char });
                            });
                            chipBtn.addEventListener("keydown", (e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                    e.preventDefault();
                                    insertIntoEditorAtCursor({ text: sym.char });
                                }
                            });

                            chipBtn.addEventListener("dragstart", (e) => {
                                didDrag = true;
                                e.stopPropagation();
                                palDragState = { type: "sym", id: sym.id };
                                chipBtn.style.opacity = "0.45";
                                e.dataTransfer.effectAllowed = "move";
                                e.dataTransfer.setData("text/plain", sym.id);
                            });
                            chipBtn.addEventListener("dragover", (e) => {
                                if (palDragState?.type !== "sym" || palDragState.id === sym.id) return;
                                e.preventDefault();
                                e.dataTransfer.dropEffect = "move";
                                const rect = chipBtn.getBoundingClientRect();
                                const isLeft = (e.clientX - rect.left) < rect.width / 2;
                                chipBtn.style.boxShadow = isLeft
                                    ? "inset 3px 0 0 var(--color-border-highlight)"
                                    : "inset -3px 0 0 var(--color-border-highlight)";
                            });
                            chipBtn.addEventListener("dragleave", () => {
                                chipBtn.style.boxShadow = "";
                            });
                            chipBtn.addEventListener("drop", async (e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                chipBtn.style.boxShadow = "";
                                if (palDragState?.type !== "sym") return;
                                const rect = chipBtn.getBoundingClientRect();
                                const insertAfter = (e.clientX - rect.left) >= rect.width / 2;
                                const movedId = palDragState.id;
                                palDragState = null;
                                await movePaletteSymbol(movedId, sym.id, insertAfter);
                            });
                            chipBtn.addEventListener("dragend", () => {
                                palDragState = null;
                                chipBtn.style.opacity = "";
                                chipBtn.style.boxShadow = "";
                                setTimeout(() => { didDrag = false; }, 0);
                            });

                            symGrid.appendChild(chipBtn);
                        }

                        symEditor.style.display = editingSymbols ? "flex" : "none";
                        symToggleBtn.innerHTML = editingSymbols
                            ? `<i class="fa-solid fa-check"></i> Done`
                            : `<i class="fa-solid fa-pen"></i> Edit Symbols`;

                        if (!editingSymbols) return;

                        symEditList.innerHTML = "";
                        paletteData.symbols.forEach((sym, sIdx) => {
                            const row = document.createElement("div");
                            row.style.cssText = "display:flex;gap:4px;align-items:center;";
                            row.innerHTML = `
                                <input type="text" data-field="char" value="${escapeAttr(sym.char)}" style="width:68px;flex:0 0 auto;font-size:12px;height:24px;" />
                                <input type="text" data-field="label" value="${escapeAttr(sym.label)}" style="flex:1;min-width:0;font-size:11px;height:24px;" />
                                <button type="button" data-act="save" style="${S.topBtn}" title="Save"><i class="fa-solid fa-floppy-disk"></i></button>
                                <button type="button" data-act="del" style="${S.topBtn}" title="Remove"><i class="${escapeAttr(CONFIG.icons.miniDelete)}"></i></button>
                            `;
                            const charInp = row.querySelector("[data-field='char']");
                            const lblInp = row.querySelector("[data-field='label']");
                            row.querySelector("[data-act='save']").addEventListener("click", async () => {
                                const nextChar = charInp.value.trim();
                                if (!nextChar) return ui.notifications.warn(CONFIG.notifications.paletteMissingSymbol);
                                paletteData.symbols[sIdx] = {
                                    ...sym,
                                    char: nextChar,
                                    label: lblInp.value.trim() || nextChar
                                };
                                await persist(CONFIG.notifications.paletteSaved);
                                renderSymbols();
                            });
                            row.querySelector("[data-act='del']").addEventListener("click", async () => {
                                paletteData.symbols.splice(sIdx, 1);
                                await persist(CONFIG.notifications.paletteSaved);
                                renderSymbols();
                            });
                            symEditList.appendChild(row);
                        });
                    };

                    const syncTemplateCategoryDropdown = (preferredCat = "") => {
                        const cats = Object.keys(paletteData.snippets);
                        tplCatSel.innerHTML = cats.map(c => `<option value="${escapeAttr(c)}">${escapeAttr(c)}</option>`).join("") +
                            `<option value="__new__">${escapeAttr(CONFIG.labels.newCategoryOption)}</option>`;
                        if (preferredCat && cats.includes(preferredCat)) {
                            tplCatSel.value = preferredCat;
                        } else if (cats.length) {
                            tplCatSel.value = cats[0];
                        } else {
                            tplCatSel.value = "__new__";
                        }
                        tplCatNew.style.display = tplCatSel.value === "__new__" ? "block" : "none";
                    };

                    const openTemplateForm = (state) => {
                        editingSnippetState = state;
                        tplForm.style.display = "flex";
                        syncTemplateCategoryDropdown(state.origCat ?? "");
                        tplCatNew.value = "";
                        tplTitleInp.value = state.title ?? "";
                        tplHtmlInp.value = state.html ?? "";
                    };

                    const closeTemplateForm = () => {
                        editingSnippetState = null;
                        tplForm.style.display = "none";
                        tplCatNew.value = "";
                        tplTitleInp.value = "";
                        tplHtmlInp.value = "";
                    };

                    const renderTemplates = () => {
                        const prevScroll = tplList.scrollTop;
                        tplList.innerHTML = "";
                        for (const [cat, items] of Object.entries(paletteData.snippets)) {
                            if (!items.length) continue;
                            const group = document.createElement("div");
                            group.style.cssText = S.group;

                            const hdr = document.createElement("div");
                            hdr.draggable = true;
                            hdr.style.cssText = `${S.hdr}cursor:grab;gap:6px;`;
                            hdr.title = "Drag to reorder category, or drop a template here to move it into this category";
                            hdr.innerHTML = `
                                <span style="display:flex;align-items:center;gap:5px;overflow:hidden;min-width:0;">
                                    <i class="${escapeAttr(CONFIG.icons.dragGrip)}" style="opacity:0.55;flex:0 0 auto;"></i>
                                    <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeAttr(cat)}</span>
                                </span>
                                <span style="opacity:0.6;margin-left:6px;flex:0 0 auto;">${items.length}</span>
                            `;

                            hdr.addEventListener("dragstart", (e) => {
                                e.stopPropagation();
                                palDragState = { type: "tplCat", cat };
                                e.dataTransfer.effectAllowed = "move";
                                e.dataTransfer.setData("text/plain", cat);
                            });
                            hdr.addEventListener("dragover", (e) => {
                                if (!palDragState) return;
                                if (palDragState.type === "tplCat" && palDragState.cat !== cat) {
                                    e.preventDefault();
                                    const rect = group.getBoundingClientRect();
                                    const isTop = (e.clientY - rect.top) < rect.height / 2;
                                    group.style.borderTop = isTop ? "2px solid var(--color-border-highlight)" : "1px solid var(--color-border-light-tertiary)";
                                    group.style.borderBottom = !isTop ? "2px solid var(--color-border-highlight)" : "1px solid var(--color-border-light-tertiary)";
                                } else if (palDragState.type === "tplItem") {
                                    e.preventDefault();
                                    hdr.style.outline = "2px dashed var(--color-border-highlight)";
                                }
                            });
                            hdr.addEventListener("dragleave", () => {
                                hdr.style.outline = "";
                                group.style.borderTop = "1px solid var(--color-border-light-tertiary)";
                                group.style.borderBottom = "1px solid var(--color-border-light-tertiary)";
                            });
                            hdr.addEventListener("drop", async (e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                hdr.style.outline = "";
                                group.style.borderTop = "1px solid var(--color-border-light-tertiary)";
                                group.style.borderBottom = "1px solid var(--color-border-light-tertiary)";
                                if (!palDragState) return;

                                if (palDragState.type === "tplCat") {
                                    const rect = group.getBoundingClientRect();
                                    const insertAfter = (e.clientY - rect.top) >= rect.height / 2;
                                    const movedCat = palDragState.cat;
                                    palDragState = null;
                                    await movePaletteCategory(movedCat, cat, insertAfter);
                                } else if (palDragState.type === "tplItem") {
                                    const { cat: srcCat, id: movedId } = palDragState;
                                    palDragState = null;
                                    await movePaletteTemplate(srcCat, movedId, cat, null, false);
                                }
                            });
                            hdr.addEventListener("dragend", () => {
                                palDragState = null;
                                hdr.style.outline = "";
                                group.style.borderTop = "1px solid var(--color-border-light-tertiary)";
                                group.style.borderBottom = "1px solid var(--color-border-light-tertiary)";
                            });

                            group.appendChild(hdr);

                            for (const tpl of items) {
                                const row = document.createElement("div");
                                row.draggable = true;
                                row.style.cssText = "display:flex;align-items:center;gap:4px;padding:4px 6px;border-top:1px solid rgba(255,255,255,0.06);";

                                const grip = document.createElement("i");
                                grip.className = CONFIG.icons.dragGrip;
                                grip.style.cssText = `${S.grip}padding:0 2px;`;
                                grip.title = "Drag to reorder or move to another category";

                                const insertBtn = document.createElement("button");
                                insertBtn.type = "button";
                                insertBtn.style.cssText = "flex:1;min-width:0;text-align:left;font-size:12px;padding:3px 7px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:flex;align-items:center;gap:6px;";
                                const previewPlain = stripHtml(tpl.html);
                                insertBtn.title = previewPlain ? `${tpl.title}\n\n${previewPlain}` : tpl.title;
                                insertBtn.innerHTML = `<i class="fa-solid fa-file-import" style="opacity:0.7;flex:0 0 auto;"></i><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeAttr(tpl.title)}</span>`;
                                preventFocusSteal(insertBtn);
                                insertBtn.addEventListener("click", () => {
                                    insertIntoEditorAtCursor({ html: tpl.html });
                                });

                                const editBtn = document.createElement("button");
                                editBtn.type = "button";
                                editBtn.style.cssText = S.topBtn;
                                editBtn.title = "Edit template";
                                editBtn.innerHTML = `<i class="fa-solid fa-pen"></i>`;
                                editBtn.addEventListener("click", () => {
                                    openTemplateForm({
                                        mode: "edit",
                                        origCat: cat,
                                        id: tpl.id,
                                        title: tpl.title,
                                        html: tpl.html
                                    });
                                });

                                const cloneBtn = document.createElement("button");
                                cloneBtn.type = "button";
                                cloneBtn.style.cssText = S.topBtn;
                                cloneBtn.title = "Clone template";
                                cloneBtn.innerHTML = `<i class="fa-regular fa-copy"></i>`;
                                cloneBtn.addEventListener("click", async () => {
                                    const arr = paletteData.snippets[cat];
                                    if (!arr) return;
                                    const idx = arr.findIndex(x => x.id === tpl.id);
                                    const clonedTitle = `${tpl.title} (Copy)`;
                                    const clonedTpl = {
                                        id: generateId(),
                                        title: clonedTitle,
                                        html: tpl.html
                                    };
                                    arr.splice(idx >= 0 ? idx + 1 : arr.length, 0, clonedTpl);
                                    await persist(fmt(CONFIG.notifications.paletteCloned, { title: clonedTitle }));
                                    renderTemplates();
                                });

                                const delTplBtn = document.createElement("button");
                                delTplBtn.type = "button";
                                delTplBtn.style.cssText = S.topBtn;
                                delTplBtn.title = "Delete template (Shift+Click to skip confirmation)";
                                delTplBtn.innerHTML = `<i class="${escapeAttr(CONFIG.icons.miniDelete)}"></i>`;
                                delTplBtn.addEventListener("click", async (e) => {
                                    if (!e.shiftKey) {
                                        const ok = await foundry.applications.api.DialogV2.confirm({
                                            window: { title: CONFIG.labels.paletteDeleteSnippetTitle },
                                            content: fmt(CONFIG.labels.paletteDeleteSnippetBody, { title: escapeAttr(tpl.title) }),
                                            rejectClose: false
                                        });
                                        if (!ok) return;
                                    }
                                    const arr = paletteData.snippets[cat];
                                    if (arr) {
                                        const idx = arr.findIndex(x => x.id === tpl.id);
                                        if (idx >= 0) arr.splice(idx, 1);
                                        if (!arr.length) delete paletteData.snippets[cat];
                                    }
                                    if (editingSnippetState?.id === tpl.id) closeTemplateForm();
                                    await persist(CONFIG.notifications.paletteSaved);
                                    renderTemplates();
                                });

                                row.addEventListener("dragstart", (e) => {
                                    e.stopPropagation();
                                    palDragState = { type: "tplItem", cat, id: tpl.id };
                                    e.dataTransfer.effectAllowed = "move";
                                    e.dataTransfer.setData("text/plain", tpl.id);
                                });
                                row.addEventListener("dragover", (e) => {
                                    if (palDragState?.type !== "tplItem" || palDragState.id === tpl.id) return;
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
                                row.addEventListener("drop", async (e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    row.style.borderTop = "1px solid rgba(255,255,255,0.06)";
                                    row.style.borderBottom = "";
                                    if (palDragState?.type !== "tplItem") return;
                                    const rect = row.getBoundingClientRect();
                                    const insertAfter = (e.clientY - rect.top) >= rect.height / 2;
                                    const { cat: srcCat, id: movedId } = palDragState;
                                    palDragState = null;
                                    await movePaletteTemplate(srcCat, movedId, cat, tpl.id, insertAfter);
                                });
                                row.addEventListener("dragend", () => {
                                    palDragState = null;
                                    row.style.borderTop = "1px solid rgba(255,255,255,0.06)";
                                    row.style.borderBottom = "";
                                });

                                row.appendChild(grip);
                                row.appendChild(insertBtn);
                                row.appendChild(editBtn);
                                row.appendChild(cloneBtn);
                                row.appendChild(delTplBtn);
                                group.appendChild(row);
                            }

                            tplList.appendChild(group);
                        }
                        tplList.scrollTop = prevScroll;
                    };

                    symToggleBtn.addEventListener("click", () => {
                        editingSymbols = !editingSymbols;
                        renderSymbols();
                    });

                    symAddBtn.addEventListener("click", async () => {
                        const charVal = symNewChar.value.trim();
                        if (!charVal) return ui.notifications.warn(CONFIG.notifications.paletteMissingSymbol);
                        const labelVal = symNewLabel.value.trim() || charVal;
                        paletteData.symbols.push({ id: generateId(), char: charVal, label: labelVal });
                        symNewChar.value = "";
                        symNewLabel.value = "";
                        await persist(CONFIG.notifications.paletteSaved);
                        renderSymbols();
                    });

                    tplCatSel.addEventListener("change", () => {
                        tplCatNew.style.display = tplCatSel.value === "__new__" ? "block" : "none";
                    });

                    tplNewBtn.addEventListener("click", () => {
                        openTemplateForm({
                            mode: "new",
                            origCat: Object.keys(paletteData.snippets)[0] ?? "",
                            id: null,
                            title: "",
                            html: ""
                        });
                    });

                    tplCancelBtn.addEventListener("click", closeTemplateForm);

                    tplSaveBtn.addEventListener("click", async () => {
                        if (!editingSnippetState) return;
                        const htmlVal = tplHtmlInp.value.trim();
                        if (!hasPayload(htmlVal)) return ui.notifications.warn(CONFIG.notifications.paletteMissingSnippet);

                        let targetCat = tplCatSel.value;
                        if (targetCat === "__new__") {
                            targetCat = sanitizeCategoryName(tplCatNew.value);
                            if (!targetCat) return ui.notifications.warn(CONFIG.notifications.missingCategory);
                        }
                        if (!paletteData.snippets[targetCat]) paletteData.snippets[targetCat] = [];

                        const titleVal = tplTitleInp.value.trim() || deriveTitle(htmlVal);

                        if (editingSnippetState.mode === "edit" && editingSnippetState.id) {
                            const origArr = paletteData.snippets[editingSnippetState.origCat];
                            const idx = origArr ? origArr.findIndex(x => x.id === editingSnippetState.id) : -1;
                            const updatedTpl = { id: editingSnippetState.id, title: titleVal, html: htmlVal };

                            if (idx >= 0 && editingSnippetState.origCat === targetCat) {
                                origArr[idx] = updatedTpl;
                            } else {
                                if (idx >= 0) origArr.splice(idx, 1);
                                if (origArr && !origArr.length) delete paletteData.snippets[editingSnippetState.origCat];
                                paletteData.snippets[targetCat].push(updatedTpl);
                            }
                        } else {
                            paletteData.snippets[targetCat].push({
                                id: generateId(),
                                title: titleVal,
                                html: htmlVal
                            });
                        }

                        closeTemplateForm();
                        await persist(CONFIG.notifications.paletteSaved);
                        renderTemplates();
                    });

                    palResetBtn.addEventListener("click", async () => {
                        const ok = await foundry.applications.api.DialogV2.confirm({
                            window: { title: CONFIG.labels.paletteResetTitle },
                            content: CONFIG.labels.paletteResetBody,
                            rejectClose: false
                        });
                        if (!ok) return;
                        paletteData = foundry.utils.deepClone(CONFIG.defaultPalette);
                        closeTemplateForm();
                        await persist(CONFIG.notifications.paletteRestored);
                        renderSymbols();
                        renderTemplates();
                    });

                    refreshOpenPaletteDialog = () => {
                        closeTemplateForm();
                        renderSymbols();
                        renderTemplates();
                    };

                    renderSymbols();
                    renderTemplates();
                },
                close: () => {
                    paletteResizeObserver?.disconnect();
                    paletteResizeObserver = null;
                    refreshOpenPaletteDialog = null;
                    globalThis.__ccsInsertDialog = null;
                },
                rejectClose: false
            });
        };

        paletteBtn.addEventListener("click", openInsertPaletteDialog);

        filterSel.addEventListener("change", renderList);
        searchInp.addEventListener("input", () => {
            clearTimeout(searchTimer);
            searchTimer = setTimeout(renderList, CONFIG.limits.searchDebounceMs);
        });
        sortSel.addEventListener("change", renderList);
        catSel.addEventListener("change", () => {
            catNew.style.display = catSel.value === "__new__" ? "block" : "none";
        });

        talkBtn.addEventListener("click", async () => {
            const htmlVal = getEditorHtml();
            if (!hasPayload(htmlVal)) return ui.notifications.warn(CONFIG.notifications.emptySpeak);

            const currentEntry = (selected.cat && selected.idx >= 0)
                ? snippets[selected.cat]?.[selected.idx]
                : null;

            const finalHtml = buildChatHtml({
                bodyHtml: htmlVal,
                title: titleInp.value.trim() || currentEntry?.title || deriveTitle(htmlVal),
                statusKey: statusSel.value,
                entryId: currentEntry?.id ?? null
            });

            const { speaker } = getActiveSpeaker();
            await ChatMessage.create({
                speaker,
                content: finalHtml,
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
            const statusVal = normalizeStatus(statusSel.value);
            const nowIso = new Date().toISOString();

            const existing = (selected.cat && selected.idx >= 0)
                ? snippets[selected.cat]?.[selected.idx]
                : null;

            const changed = !existing
                || existing.title !== titleVal
                || existing.status !== statusVal
                || existing.content !== htmlVal
                || selected.cat !== targetCat;

            const updatedEntry = {
                id: existing?.id || generateId(),
                title: titleVal,
                status: statusVal,
                content: htmlVal,
                created: existing?.created || nowIso,
                modified: changed ? nowIso : (existing?.modified || nowIso),
                parents: existing?.parents ? [...existing.parents] : []
            };

            if (existing) {
                if (selected.cat === targetCat) {
                    snippets[targetCat][selected.idx] = updatedEntry;
                } else {
                    snippets[selected.cat].splice(selected.idx, 1);
                    snippets[targetCat].push(updatedEntry);
                    selected = { cat: targetCat, idx: snippets[targetCat].length - 1 };
                }
            } else {
                snippets[targetCat].push(updatedEntry);
                selected = { cat: targetCat, idx: snippets[targetCat].length - 1 };
            }

            setMetadataDisplay(updatedEntry);
            renderRelations(updatedEntry);
            catNew.value = "";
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
            const statusVal = normalizeStatus(statusSel.value);
            const nowIso = new Date().toISOString();

            const newEntry = {
                id: generateId(),
                title: titleVal,
                status: statusVal,
                content: htmlVal,
                created: nowIso,
                modified: nowIso,
                parents: []
            };

            snippets[targetCat].push(newEntry);
            selected = { cat: targetCat, idx: snippets[targetCat].length - 1 };
            setMetadataDisplay(newEntry);
            renderRelations(newEntry);
            catNew.value = "";
            if (await persist(fmt(CONFIG.notifications.added, { title: titleVal, category: targetCat }))) {
                syncCategoryDropdowns();
                renderList();
            }
        });

        delBtn.addEventListener("click", async (e) => {
            if (!selected.cat || selected.idx < 0 || !snippets[selected.cat]?.[selected.idx]) {
                return ui.notifications.warn(CONFIG.notifications.noSelection);
            }
            await confirmAndDelete(selected.cat, selected.idx, e.shiftKey);
        });

        exportBtn.addEventListener("click", () => {
            const safeUser = game.user.name.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-|-$/g, "") || "user";
            const dateStr = new Date().toISOString().slice(0, 10);
            const filename = `${exportFilenamePrefix}-${safeUser}-${dateStr}.json`;
            const payload = {
                format: "foundry-character-snippets",
                version: 4,
                exportedAt: new Date().toISOString(),
                exportedBy: game.user.name,
                snippets,
                [PALETTE_FLAG_SECTION]: paletteData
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
                if (file.size > CONFIG.limits.maxImportBytes) {
                    return ui.notifications.error(CONFIG.notifications.importTooLarge);
                }

                let parsed;
                try {
                    const text = await file.text();
                    parsed = JSON.parse(text);
                } catch {
                    return ui.notifications.error(CONFIG.notifications.importReadError);
                }

                const hasImportedPalette = Boolean(
                    (parsed?.[PALETTE_FLAG_SECTION] && typeof parsed[PALETTE_FLAG_SECTION] === "object") ||
                    (parsed?.snippets?.[PALETTE_FLAG_SECTION] && typeof parsed.snippets[PALETTE_FLAG_SECTION] === "object")
                );
                const { data: imported, palette: importedPalette } = normalizeData(parsed);
                const catNames = Object.keys(imported);
                const totalIncoming = countEntries(imported);

                if (!catNames.length || !totalIncoming) {
                    return ui.notifications.warn(CONFIG.notifications.importInvalid);
                }

                const mode = await foundry.applications.api.DialogV2.wait({
                    window: { title: CONFIG.labels.importDialogTitle, icon: CONFIG.buttons.import.icon },
                    content: fmt(CONFIG.labels.importDialogBody, { count: totalIncoming, categories: catNames.length }),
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

                let noteMsg = "";
                if (mode === "replace") {
                    const existingCount = countEntries(snippets);
                    if (existingCount > 0) {
                        const confirmedOverwrite = await foundry.applications.api.DialogV2.confirm({
                            window: { title: CONFIG.labels.replaceConfirmTitle },
                            content: fmt(CONFIG.labels.replaceConfirmBody, {
                                existing: existingCount,
                                incoming: totalIncoming
                            }),
                            rejectClose: false
                        });
                        if (!confirmedOverwrite) return;
                    }
                    await backupLibrary("before-replace-import");
                    snippets = imported;
                    if (hasImportedPalette) paletteData = importedPalette;
                    noteMsg = fmt(CONFIG.notifications.importedReplaced, { count: totalIncoming });
                } else {
                    // id -> { cat, item }; positions are resolved via the item reference at write time,
                    // so earlier splices can never point a later update at the wrong entry.
                    const existingById = new Map();
                    for (const [cat, items] of Object.entries(snippets)) {
                        for (const item of items) {
                            if (item.id) existingById.set(item.id, { cat, item });
                        }
                    }

                    let addedCount = 0;
                    let updatedCount = 0;
                    let skippedCount = 0;

                    for (const [cat, items] of Object.entries(imported)) {
                        if (!snippets[cat]) snippets[cat] = [];

                        for (const incomingItem of items) {
                            const match = incomingItem.id ? existingById.get(incomingItem.id) : null;

                            if (match) {
                                const incomingMod = Date.parse(incomingItem.modified ?? "") || 0;
                                const existingMod = Date.parse(match.item.modified ?? "") || 0;
                                const parentsChanged = JSON.stringify(incomingItem.parents ?? []) !== JSON.stringify(match.item.parents ?? []);
                                const hasChanged = incomingItem.title !== match.item.title
                                    || incomingItem.status !== match.item.status
                                    || incomingItem.content !== match.item.content
                                    || cat !== match.cat
                                    || parentsChanged;

                                if (hasChanged && incomingMod > existingMod) {
                                    const mergedItem = {
                                        ...incomingItem,
                                        created: match.item.created || incomingItem.created
                                    };
                                    const srcArr = snippets[match.cat];
                                    const pos = srcArr ? srcArr.indexOf(match.item) : -1;
                                    if (pos >= 0 && match.cat === cat) {
                                        srcArr[pos] = mergedItem;
                                    } else {
                                        if (pos >= 0) srcArr.splice(pos, 1);
                                        snippets[cat].push(mergedItem);
                                    }
                                    existingById.set(mergedItem.id, { cat, item: mergedItem });
                                    updatedCount++;
                                } else {
                                    skippedCount++;
                                }
                            } else {
                                const exactDuplicate = snippets[cat].some(
                                    ex => ex.title === incomingItem.title && ex.content === incomingItem.content
                                );
                                if (exactDuplicate) {
                                    skippedCount++;
                                } else {
                                    snippets[cat].push(incomingItem);
                                    existingById.set(incomingItem.id, { cat, item: incomingItem });
                                    addedCount++;
                                }
                            }
                        }
                    }

                    if (hasImportedPalette) {
                        const existingSymChars = new Set(paletteData.symbols.map(s => s.char));
                        for (const sym of importedPalette.symbols) {
                            if (!existingSymChars.has(sym.char)) {
                                paletteData.symbols.push(sym);
                                existingSymChars.add(sym.char);
                            }
                        }
                        for (const [pCat, pItems] of Object.entries(importedPalette.snippets)) {
                            if (!paletteData.snippets[pCat]) paletteData.snippets[pCat] = [];
                            const existingIds = new Set(paletteData.snippets[pCat].map(x => x.id));
                            for (const pItem of pItems) {
                                if (!existingIds.has(pItem.id)) {
                                    paletteData.snippets[pCat].push(pItem);
                                    existingIds.add(pItem.id);
                                }
                            }
                        }
                    }

                    noteMsg = fmt(CONFIG.notifications.importedMerged, {
                        added: addedCount,
                        updated: updatedCount,
                        skipped: skippedCount
                    });
                }

                if (await persist(noteMsg)) {
                    syncCategoryDropdowns();
                    refreshOpenPaletteDialog?.();
                    const firstC = Object.keys(snippets)[0] ?? CONFIG.labels.defaultCategory;
                    if (snippets[firstC]?.length) {
                        selectEntry(firstC, 0);
                    } else {
                        clearEditorState();
                        renderList();
                    }
                }
            });
            fileInput.click();
        });

        resetBtn.addEventListener("click", async () => {
            const ok = await foundry.applications.api.DialogV2.confirm({
                window: { title: CONFIG.labels.resetConfirmTitle },
                content: fmt(CONFIG.labels.resetConfirmBody, { user: escapeAttr(game.user.name) }),
                rejectClose: false
            });
            if (!ok) return;
            await backupLibrary("before-reset");
            const { data } = normalizeData(foundry.utils.deepClone(CONFIG.defaults));
            snippets = data;
            if (await persist(CONFIG.notifications.restored)) {
                syncCategoryDropdowns();
                const firstC = Object.keys(snippets)[0];
                if (firstC && snippets[firstC]?.length) {
                    selectEntry(firstC, 0);
                } else {
                    clearEditorState();
                    renderList();
                }
            }
        });

        titleInp.value = firstEntry?.title ?? "";
        statusSel.value = normalizeStatus(firstEntry?.status);
        setMetadataDisplay(firstEntry);
        renderRelations(firstEntry);
        setEditorHtml(firstEntry?.content ?? "");
        syncCategoryDropdowns();
        renderList();
    },
    close: () => {
        clearTimeout(searchTimer);
        resizeObserver?.disconnect();
        paletteResizeObserver?.disconnect();
        if (selectionChangeHandler) {
            document.removeEventListener("selectionchange", selectionChangeHandler);
            selectionChangeHandler = null;
        }
        if (controlTokenHookId !== null) {
            Hooks.off("controlToken", controlTokenHookId);
            controlTokenHookId = null;
        }
        if (globalThis.__ccsInsertDialog?.rendered) {
            globalThis.__ccsInsertDialog.close?.();
        }
        globalThis.__ccsInsertDialog = null;
        globalThis.__ccsDialog = null;
    },
    rejectClose: false
});