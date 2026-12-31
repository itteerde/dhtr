/**
 * Universal World & Compendium Exporter (Foundry VTT v13/v14)
 * Tailored for Foundryborne / Daggerheart & static compendium site generation.
 * Uses DialogV2 & modern Foundry APIs.
 */

(async () => {
    const DOCUMENT_TYPES = [
        "Actor",
        "Item",
        "JournalEntry",
        "RollTable",
        "Macro",
        "Scene",
        "Playlist",
        "Cards"
    ];

    // Build HTML checkboxes for document types
    const docTypeCheckboxes = DOCUMENT_TYPES.map(
        (type) => `
      <label style="display:flex; align-items:center; gap:6px; cursor:pointer;">
        <input type="checkbox" name="docTypes" value="${type}" ${["Actor", "Item", "JournalEntry"].includes(type) ? "checked" : ""} />
        ${type}
      </label>`
    ).join("");

    // Build options for Compendium Packs
    const packOptions = game.packs
        .filter((p) => DOCUMENT_TYPES.includes(p.documentName))
        .map((p) => `<option value="${p.collection}">[${p.documentName}] ${p.title} (${p.collection})</option>`)
        .join("");

    // Prompt user with DialogV2
    const config = await foundry.applications.api.DialogV2.wait({
        window: { title: "Universal Exporter (Foundryborne / Daggerheart)" },
        position: { width: 520 },
        content: `
      <form class="standard-form" style="display:flex; flex-direction:column; gap:12px;">
        <fieldset>
          <legend>1. Source</legend>
          <div class="form-group">
            <label>Export From:</label>
            <select name="sourceType" id="exp-source-type">
              <option value="world">World Collections (Sidebar)</option>
              <option value="compendium">Single Compendium Pack</option>
              <option value="all-compendiums">All Unlocked/Accessible Compendiums</option>
            </select>
          </div>
          <div class="form-group" id="exp-pack-group" style="display:none;">
            <label>Select Pack:</label>
            <select name="packId">
              ${packOptions || '<option value="">No packs found</option>'}
            </select>
          </div>
        </fieldset>

        <fieldset id="exp-types-fieldset">
          <legend>2. Document Types to Export</legend>
          <div style="display:grid; grid-template-columns: repeat(2, 1fr); gap:6px;">
            ${docTypeCheckboxes}
          </div>
        </fieldset>

        <fieldset>
          <legend>3. Export Mode & Enrichment</legend>
          <div class="form-group">
            <label>Output Structure:</label>
            <select name="exportMode">
              <option value="website">Website / Compendium Bundle (Enriched JSON + Metadata)</option>
              <option value="transfer">World Transfer (Clean Foundry toObject() JSON)</option>
              <option value="both">Both (Separate files downloaded)</option>
            </select>
          </div>
          <label style="display:flex; align-items:center; gap:6px; cursor:pointer; margin-top:4px;">
            <input type="checkbox" name="enrichHTML" checked />
            Enrich HTML/Links (for Website rendering: resolves @UUID &amp; rolls)
          </label>
          <label style="display:flex; align-items:center; gap:6px; cursor:pointer; margin-top:4px;">
            <input type="checkbox" name="includeFolders" checked />
            Include Folder Hierarchy paths (e.g., "Adversaries/Tier 1")
          </label>
          <label style="display:flex; align-items:center; gap:6px; cursor:pointer; margin-top:4px;">
            <input type="checkbox" name="splitByType" />
            Download one JSON file per Document Type (instead of one bundle)
          </label>
        </fieldset>
      </form>
      <script>
        const srcSel = document.getElementById("exp-source-type");
        const packGrp = document.getElementById("exp-pack-group");
        const typesFs = document.getElementById("exp-types-fieldset");
        srcSel?.addEventListener("change", () => {
          packGrp.style.display = srcSel.value === "compendium" ? "flex" : "none";
          typesFs.style.display = srcSel.value === "compendium" ? "none" : "block";
        });
      </script>
    `,
        buttons: [
            {
                action: "export",
                label: "Export JSON",
                icon: "fa-solid fa-download",
                default: true,
                callback: (event, button, dialog) => {
                    const form = button.form;
                    const docTypes = Array.from(form.querySelectorAll('input[name="docTypes"]:checked')).map((el) => el.value);
                    return {
                        sourceType: form.sourceType.value,
                        packId: form.packId?.value,
                        docTypes,
                        exportMode: form.exportMode.value,
                        enrichHTML: form.enrichHTML.checked,
                        includeFolders: form.includeFolders.checked,
                        splitByType: form.splitByType.checked
                    };
                }
            },
            {
                action: "cancel",
                label: "Cancel",
                icon: "fa-solid fa-times"
            }
        ],
        rejectClose: false
    });

    if (!config) return;

    // Helper: Resolve full folder path for a document
    const getFolderPath = (doc) => {
        const parts = [];
        let current = doc.folder;
        while (current) {
            parts.unshift(current.name);
            current = current.folder;
        }
        return parts.join("/");
    };

    // Helper: Recursively enrich HTML strings inside common Daggerheart/Foundry fields
    const enrichText = async (text) => {
        if (!text || typeof text !== "string") return text;
        try {
            const enricher = foundry.applications?.ux?.TextEditor?.implementation ?? TextEditor;
            return await enricher.enrichHTML(text, { async: true, secrets: true });
        } catch (e) {
            return text;
        }
    };

    // Helper: Process a single document into either Transfer or Website format
    const serializeDoc = async (doc, mode) => {
        const raw = doc.toObject(false); // Clean object preserving _id, flags, system, items, effects

        if (mode === "transfer") {
            return raw;
        }

        // Website / Compendium processing mode
        const enriched = {
            _meta: {
                uuid: doc.uuid,
                id: doc.id,
                name: doc.name,
                documentName: doc.documentName,
                type: doc.type || "base",
                folderPath: config.includeFolders ? getFolderPath(doc) : "",
                img: doc.img || null,
                pack: doc.pack || null,
                exportedAt: new Date().toISOString()
            },
            data: raw
        };

        if (config.enrichHTML) {
            // Enrich common description fields in system data
            if (raw.system?.description && typeof raw.system.description === "string") {
                enriched._meta.enrichedDescription = await enrichText(raw.system.description);
            } else if (raw.system?.description?.value) {
                enriched._meta.enrichedDescription = await enrichText(raw.system.description.value);
            }
            // Enrich JournalEntry pages
            if (doc.documentName === "JournalEntry" && Array.isArray(raw.pages)) {
                enriched._meta.enrichedPages = [];
                for (const page of raw.pages) {
                    enriched._meta.enrichedPages.push({
                        id: page._id,
                        name: page.name,
                        type: page.type,
                        content: page.text?.content ? await enrichText(page.text.content) : ""
                    });
                }
            }
        }

        return enriched;
    };

    // Helper: Trigger browser download via Foundry's saveDataToFile
    const downloadJSON = (obj, filename) => {
        const jsonString = JSON.stringify(obj, null, 2);
        foundry.utils.saveDataToFile(jsonString, "application/json", filename);
    };

    ui.notifications.info("Gathering documents for export... Please wait.");

    // Gather documents based on sourceType
    const collected = {}; // { Actor: [...docs], Item: [...docs] }

    if (config.sourceType === "world") {
        for (const type of config.docTypes) {
            const collection = game.collections.get(type);
            if (collection) {
                collected[type] = Array.from(collection.values());
            }
        }
    } else if (config.sourceType === "compendium") {
        const pack = game.packs.get(config.packId);
        if (!pack) return ui.notifications.error("Selected compendium pack not found.");
        const docs = await pack.getDocuments();
        collected[pack.documentName] = docs;
    } else if (config.sourceType === "all-compendiums") {
        for (const pack of game.packs) {
            if (!config.docTypes.includes(pack.documentName)) continue;
            const docs = await pack.getDocuments();
            if (!collected[pack.documentName]) collected[pack.documentName] = [];
            collected[pack.documentName].push(...docs);
        }
    }

    // Run serialization for chosen mode(s)
    const modes = config.exportMode === "both" ? ["transfer", "website"] : [config.exportMode];
    const worldSlug = game.world.id.replace(/[^a-z0-9_-]/gi, "_");
    const dateStamp = new Date().toISOString().slice(0, 10);

    for (const mode of modes) {
        const bundle = {
            exportInfo: {
                worldId: game.world.id,
                worldTitle: game.world.title,
                systemId: game.system.id,
                systemVersion: game.system.version,
                foundryVersion: game.version,
                mode,
                exportedAt: new Date().toISOString()
            },
            collections: {}
        };

        for (const [docType, docs] of Object.entries(collected)) {
            if (!docs.length) continue;
            const serializedList = [];
            for (const doc of docs) {
                serializedList.push(await serializeDoc(doc, mode));
            }

            if (config.splitByType) {
                downloadJSON(
                    { exportInfo: bundle.exportInfo, documentType: docType, items: serializedList },
                    `${worldSlug}_${docType}_${mode}_${dateStamp}.json`
                );
            } else {
                bundle.collections[docType] = serializedList;
            }
        }

        if (!config.splitByType) {
            downloadJSON(bundle, `${worldSlug}_export_${mode}_${dateStamp}.json`);
        }
    }

    ui.notifications.info("Export complete! Check your downloads folder.");
})();