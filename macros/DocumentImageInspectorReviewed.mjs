/**
 * Document Image Inspector (Foundry VTT v14)
 * Resolves any document UUID(s), selected/targeted tokens, or open ImagePopout windows,
 * displays images/videos in a 6x6 thumbnail grid with lazy loading above 3 pages,
 * and maintains a persistent per-user history of the last 50 inspections.
 *
 * PATCHED:
 *  - Selected/targeted tokens: ALL of them, inspected as Token document (texture, ring, delta overrides)
 *    AND their actor; works for unlinked tokens and tokens without an actor
 *  - Several UUIDs at once (space/comma/newline separated, @UUID links allowed)
 *  - Video tokens (webm/mp4/m4v) are found and shown
 *  - Inert HTML parsing (no image loads / handlers while scanning), cheap pre-checks before regex/HTML work
 *  - Embedded documents are no longer scanned twice
 *  - Lazy loader no longer stalls; stale async results can't overwrite newer ones
 *  - Auto-open scan is not written to history; history stores UUIDs (fresh data), capped popout snapshots
 * 
 * suggested icon: icons/tools/scribal/magnifying-glass.webp
 */

const CONFIG = {
    storage: {
        flagScope: "world",
        historyFlagKey: "imageInspectorHistory",
        maxHistory: 50,
        maxSnapshotImages: 300
    },
    window: {
        title: "Document Image Inspector",
        icon: "fa-solid fa-images",
        width: 980,
        height: 780
    },
    grid: {
        columns: 6,
        rowsPerPage: 6,          // 6 x 6 = 36 thumbnails per page
        eagerPages: 3            // > 3 pages (108+ images) triggers lazy loading on scroll
    },
    chat: {
        videoAutoplay: true      // muted + loop, so animated tokens play when posted to chat
    },
    scan: {
        includeFlags: true,      // module data (e.g. Tokenizer sources) lives in flags
        maxDepth: 16
    },
    imageExtensions: ["webp", "png", "jpg", "jpeg", "gif", "svg", "avif", "bmp", "tiff"],
    videoExtensions: ["webm", "mp4", "m4v"],
    labels: {
        uuidPlaceholder: "Paste one or more UUIDs (e.g. JournalEntry.abc123 Actor.xyz789 Compendium.pack.Item.id)...",
        scanButton: "Inspect",
        inspectSelectedToken: "Selected Token(s)",
        inspectTargetedToken: "Targeted Token(s)",
        inspectPopouts: "Open Popouts",
        historyDefaultOption: "History (0)...",
        historyOptionPrefix: "History ({count})...",
        clearHistoryTooltip: "Clear inspection history",
        emptyPrompt: "Paste a Foundry VTT Document UUID above, or grab images from <strong>Selected Token(s)</strong>, <strong>Targeted Token(s)</strong>, or <strong>Open Popouts</strong>.",
        noImagesFound: "No image references were found inside <strong>{name}</strong> ({type}).",
        summary: "<strong>{name}</strong> <span style=\"opacity:0.7;\">({type})</span> — <strong>{total}</strong> unique image(s) found",
        lazyStatus: "Showing {shown} of {total} (scroll down to load more)",
        allLoadedStatus: "All {total} image(s) loaded",
        loadMoreButton: "Load Next Page (+{count})",
        copyPathTooltip: "Click to copy image path",
        openPreviewTooltip: "Open full-size preview",
        sendToChatTooltip: "Post image to chat",
        popoutGroupLabel: "Open Popouts ({count})",
        popoutTypeLabel: "ImagePopout",
        clearHistoryTitle: "Clear Inspection History?",
        clearHistoryBody: "<p>Remove all <strong>{count}</strong> saved history entries for <strong>{user}</strong>?</p>"
    },
    icons: {
        scan: "fa-solid fa-magnifying-glass",
        token: "fa-solid fa-user-astronaut",
        target: "fa-solid fa-crosshairs",
        popouts: "fa-solid fa-window-restore",
        historyClear: "fa-solid fa-broom",
        copy: "fa-solid fa-copy",
        chat: "fa-solid fa-comment-dots",
        broken: "fa-solid fa-image-slash"
    },
    notifications: {
        missingUuid: "Please enter or paste a Document UUID.",
        notFound: "Could not resolve any document for: {uuid}",
        partialNotFound: "Could not resolve {count} UUID(s), skipped: {uuid}",
        noTokenSelected: "No token is currently selected on the canvas.",
        noTokenTargeted: "No token is currently targeted on the canvas.",
        noOpenPopouts: "No open Image Popout windows found.",
        copied: "Copied path: {src}",
        copyFailed: "Could not access the clipboard.",
        postedToChat: "Posted image to chat.",
        historyCleared: "Inspection history cleared.",
        historySaveFailed: "Could not save the inspection history."
    }
};

const PAGE_SIZE = CONFIG.grid.columns * CONFIG.grid.rowsPerPage; // 36
const EAGER_LIMIT = PAGE_SIZE * CONFIG.grid.eagerPages;         // 108
const ALL_EXT = [...CONFIG.imageExtensions, ...CONFIG.videoExtensions];
const EXT_ALT = ALL_EXT.join("|");
const IMG_EXT_REGEX = new RegExp(`\\.(?:${EXT_ALT})(?:[?#][^"'\\s)]*)?$`, "i");
const VIDEO_EXT_REGEX = new RegExp(`\\.(?:${CONFIG.videoExtensions.join("|")})(?:[?#].*)?$`, "i");
const HAS_EXT_REGEX = new RegExp(`\\.(?:${EXT_ALT})`, "i");
const URL_IN_TEXT_REGEX = new RegExp(`(?:https?:\\/\\/|\\/)?[^\\s"'<>()]+?\\.(?:${EXT_ALT})(?:[?#][^\\s"'<>()]*)?`, "gi");

const fmt = (str, vars = {}) =>
    String(str ?? "").replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? vars[k] : `{${k}}`));

const escapeAttr = str =>
    String(str ?? "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const isVideoSrc = (src) => VIDEO_EXT_REGEX.test(String(src ?? ""));

// data: URIs must never end up as "file names", titles or tooltips.
const displayName = (src) => {
    const s = String(src ?? "");
    if (s.startsWith("data:")) return `Embedded image (${/^data:([^;,]+)/i.exec(s)?.[1] ?? "data"})`;
    return s.split("/").pop()?.split("?")[0] || s;
};
const truncate = (s, n = 200) => (String(s).length > n ? `${String(s).slice(0, n)}…` : String(s));

const hashString = (s) => {
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
};

const isLikelyImagePath = (val) => {
    if (typeof val !== "string") return false;
    const trimmed = val.trim();
    if (!trimmed || trimmed.length > 2048) return false;
    if (trimmed.startsWith("data:image/")) return true;
    if (/[<>\n\r]/.test(trimmed)) return false; // prose / markup that merely ends in ".png"
    return IMG_EXT_REGEX.test(trimmed);
};

// Singleton: avoid two windows racing on the same history flag.
const existingDlg = globalThis.__diiDialog;
if (existingDlg?.rendered) {
    existingDlg.bringToFront?.();
    return;
}

// Load persistent per-user history
let history = foundry.utils.deepClone(
    game.user.getFlag(CONFIG.storage.flagScope, CONFIG.storage.historyFlagKey) ?? []
);
if (!Array.isArray(history)) history = [];

const saveHistory = async () => {
    history = history.slice(0, CONFIG.storage.maxHistory);
    try {
        await game.user.setFlag(CONFIG.storage.flagScope, CONFIG.storage.historyFlagKey, history);
    } catch (err) {
        console.error("Image Inspector | could not save history", err);
        ui.notifications.warn(CONFIG.notifications.historySaveFailed);
    }
};

/**
 * Adds or updates an item at the top of the history list (capped at CONFIG.storage.maxHistory).
 * Item shape:
 *  - { kind: "uuid", key: "uuid1 uuid2 ...", label, docType, timestamp }
 *  - { kind: "popouts", key, label, docType, images: Array<{src, sources}>, timestamp }
 */
const recordHistory = async (entry) => {
    const idx = history.findIndex(h => h.kind === entry.kind && h.key === entry.key);
    if (idx !== -1) history.splice(idx, 1);
    history.unshift({ ...entry, timestamp: Date.now() });
    await saveHistory();
};

// Inert parsing: DOMParser documents never load images or run handlers.
const parseHtml = html => new DOMParser().parseFromString(String(html ?? ""), "text/html").body;

/**
 * Extracts media URLs from an HTML string (<img>, <video>, <source>, inline background-image, plain URLs).
 */
const extractImagesFromHtml = (html, addImage, sourceLabel) => {
    if (typeof html !== "string" || !html.trim()) return;
    const body = parseHtml(html);

    // Remember what the structured pass found, so the raw-text pass below doesn't re-add the same
    // URL with an extra generic source label.
    const structured = new Set();
    const addStructured = (src, label) => {
        structured.add(src);
        addImage(src, label);
    };

    for (const node of body.querySelectorAll("img[src], video[src], source[src]")) {
        const src = node.getAttribute("src")?.trim();
        if (src) addStructured(src, node.getAttribute("alt")?.trim() || sourceLabel);
    }

    for (const el of body.querySelectorAll("[style]")) {
        // Regex on the attribute instead of CSSOM longhands: those are empty when a shorthand uses var().
        const styleAttr = el.getAttribute("style") ?? "";
        for (const m of styleAttr.matchAll(/url\(\s*(['"]?)(.*?)\1\s*\)/gi)) {
            const url = m[2]?.trim();
            if (url) addStructured(url, sourceLabel);
        }
    }

    // Raw-markup pass (deliberately NOT textContent): it still finds URLs in attributes the structured
    // pass doesn't know about (href, data-src, data-tooltip, srcset ...).
    if (HAS_EXT_REGEX.test(html)) {
        for (const match of html.matchAll(URL_IN_TEXT_REGEX)) {
            if (!structured.has(match[0])) addImage(match[0], sourceLabel);
        }
    }
};

/**
 * Walks the given documents (and their embedded documents, token actors, folder contents)
 * and returns all unique media paths with the places they were found.
 */
const collectDocumentImages = (docs) => {
    const found = new Map(); // src -> { src, sources: Set<string> }
    const visited = new Set();

    const addImage = (rawSrc, sourceLabel = "Document") => {
        const src = String(rawSrc ?? "").trim();
        if (!src) return;
        if (/^(?:javascript|vbscript):/i.test(src)) return;
        if (!found.has(src)) found.set(src, { src, sources: new Set([sourceLabel]) });
        else found.get(src).sources.add(sourceLabel);
    };

    const scanString = (val, path) => {
        if (isLikelyImagePath(val)) addImage(val, path);
        else if (val.includes("<")) extractImagesFromHtml(val, addImage, path);
        else if (HAS_EXT_REGEX.test(val)) {
            for (const match of val.matchAll(URL_IN_TEXT_REGEX)) addImage(match[0], path);
        }
    };

    const walkValue = (val, path, depth = 0) => {
        if (!val || depth > CONFIG.scan.maxDepth) return;
        if (typeof val === "string") return scanString(val, path);
        if (Array.isArray(val)) {
            val.forEach((item, i) => walkValue(item, `${path}[${i}]`, depth + 1));
            return;
        }
        if (typeof val === "object") {
            for (const [k, v] of Object.entries(val)) {
                if (k === "_id" || k === "_stats") continue;
                if (k === "flags" && !CONFIG.scan.includeFlags) continue;
                walkValue(v, path ? `${path}.${k}` : k, depth + 1);
            }
        }
    };

    const inspectDoc = (target, prefix = "") => {
        if (!target || typeof target !== "object") return;
        const docKey = target.uuid ?? `${target.documentName}:${target.id}`;
        if (visited.has(docKey)) return;
        visited.add(docKey);

        const docLabel = prefix || target.name || target.documentName || "Document";
        const collections = (target.collections && typeof target.collections === "object") ? target.collections : {};

        // Scan this document's own data WITHOUT its embedded collections (they are visited separately,
        // which gives accurate labels and avoids scanning every embedded document twice).
        if (typeof target.toObject === "function") {
            const raw = target.toObject(false);
            for (const key of Object.keys(collections)) delete raw[key];
            walkValue(raw, docLabel);
        }

        for (const col of Object.values(collections)) {
            if (typeof col?.[Symbol.iterator] !== "function") continue;
            for (const embedded of col) {
                inspectDoc(embedded, `${docLabel} → ${embedded.name || embedded.documentName}`);
            }
        }

        // Token -> its actor (synthetic actor for unlinked tokens, world actor otherwise)
        if (target.documentName === "Token" && target.actor) {
            inspectDoc(target.actor, `${docLabel} → Actor: ${target.actor.name}`);
        }

        // Folder -> contents of the folder and all subfolders (index-only compendium entries are skipped)
        if (target.documentName === "Folder") {
            const folders = [target, ...(target.getSubfolders?.(true) ?? [])];
            for (const folder of folders) {
                for (const child of folder.contents ?? []) {
                    if (typeof child?.toObject === "function") {
                        inspectDoc(child);
                    } else if (child && typeof child === "object") {
                        // Compendium folders hold lightweight index entries (img/thumb only, as far as
                        // the pack's index fields go): scan what is there instead of silently skipping.
                        walkValue(child, `${folder.name} → ${child.name || child._id}`);
                    }
                }
            }
        }
    };

    for (const doc of docs) inspectDoc(doc);

    return Array.from(found.values()).map(item => ({
        src: item.src,
        sources: Array.from(item.sources).join(", ")
    }));
};

/**
 * Collects unique media URLs from all currently open ImagePopout windows.
 */
const collectOpenPopoutImages = () => {
    const popouts = Array.from(foundry.applications.instances.values())
        .filter(app => app instanceof foundry.applications.apps.ImagePopout || app.element?.classList.contains("image-popout"));

    const found = new Map(); // src -> { src, titles: Set<string> }
    const windowTitles = [];

    for (const app of popouts) {
        const src = String(
            app.options?.src
            || app.object
            || app.element?.querySelector("img, video")?.getAttribute("src")
            || app.document?.img // unverified fallback for document-backed popouts
            || ""
        ).trim();
        if (!src) continue;

        const winTitle = String(app.title || app.options?.window?.title || "").trim()
            || displayName(src)
            || "Image Popout";

        if (!windowTitles.includes(winTitle)) windowTitles.push(winTitle);

        if (!found.has(src)) found.set(src, { src, titles: new Set([winTitle]) });
        else found.get(src).titles.add(winTitle);
    }

    return {
        images: Array.from(found.values()).map(item => ({
            src: item.src,
            sources: Array.from(item.titles).join(", ")
        })),
        windowTitles
    };
};

/** Token helpers: every selected / targeted token, as Token documents (actor is followed during the scan). */
const getControlledTokens = () => Array.from(canvas?.tokens?.controlled ?? []);
const getTargetedTokens = () => Array.from(game.user?.targets ?? []);
const tokenUuids = (tokens) =>
    Array.from(new Set(tokens.map(t => t?.document?.uuid).filter(Boolean)));

/** Accepts several UUIDs separated by whitespace/commas/semicolons, and @UUID[...]{...} links. */
const parseUuids = (raw) =>
    Array.from(new Set(
        String(raw ?? "")
            .replace(/@UUID\[([^\]]+)\](?:\{[^}]*\})?/gi, " $1 ")
            .split(/[\s,;]+/)
            .map(s => s.trim())
            .filter(Boolean)
    ));

// Prioritize controlled (selected) tokens, then fall back to targeted tokens
const defaultUuids = (() => {
    const controlled = tokenUuids(getControlledTokens());
    return controlled.length ? controlled : tokenUuids(getTargetedTokens());
})();

// Inline styles only — DialogV2 sanitizes out <style> tags
const S = {
    wrap: "display:grid;grid-template-rows:auto auto auto 1fr auto;gap:8px;height:660px;overflow:hidden;",
    topBar: "display:flex;gap:6px;align-items:center;",
    historyBar: "display:flex;gap:6px;align-items:center;",
    statusBar: "display:flex;justify-content:space-between;align-items:center;font-size:12px;padding:4px 8px;background:rgba(0,0,0,0.2);border-radius:4px;min-height:28px;",
    scrollArea: "overflow-y:auto;padding:4px;border:1px solid var(--color-border-light-tertiary);border-radius:4px;min-height:0;",
    grid: `display:grid;grid-template-columns:repeat(${CONFIG.grid.columns}, minmax(0, 1fr));gap:8px;align-content:start;`,
    card: "display:flex;flex-direction:column;border:1px solid var(--color-border-light-tertiary);border-radius:4px;overflow:hidden;background:rgba(0,0,0,0.25);aspect-ratio:1/1;position:relative;",
    thumbBox: "flex:1;min-height:0;display:flex;align-items:center;justify-content:center;overflow:hidden;cursor:pointer;background:repeating-conic-gradient(rgba(255,255,255,0.04) 0% 25%, transparent 0% 50%) 50% / 14px 14px;",
    img: "width:100%;height:100%;object-fit:contain;display:block;",
    cardFooter: "display:flex;align-items:center;justify-content:space-between;gap:2px;padding:2px 4px;background:rgba(0,0,0,0.65);font-size:10px;border-top:1px solid rgba(255,255,255,0.08);",
    fileName: "flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;opacity:0.9;",
    iconBtn: "cursor:pointer;opacity:0.75;padding:1px 3px;flex:0 0 auto;",
    footerBar: "display:flex;justify-content:space-between;align-items:center;gap:8px;min-height:28px;"
};

const content = `
<div id="dii-wrap" style="${S.wrap}">
  <div style="${S.topBar}">
    <input id="dii-uuid-inp" type="text" value="${escapeAttr(defaultUuids.join(" "))}" placeholder="${escapeAttr(CONFIG.labels.uuidPlaceholder)}" style="flex:1;min-width:0;" />
    <button type="button" id="dii-scan-btn" style="flex:0 0 auto;width:auto;padding:0 12px;font-weight:bold;">
      <i class="${escapeAttr(CONFIG.icons.scan)}"></i> ${escapeAttr(CONFIG.labels.scanButton)}
    </button>
  </div>

  <div style="${S.historyBar}">
    <select id="dii-history-sel" style="flex:1;min-width:0;"></select>
    <button type="button" id="dii-history-clear-btn" style="flex:0 0 auto;width:auto;padding:0 8px;" title="${escapeAttr(CONFIG.labels.clearHistoryTooltip)}">
      <i class="${escapeAttr(CONFIG.icons.historyClear)}"></i>
    </button>
    <button type="button" id="dii-token-btn" style="flex:0 0 auto;width:auto;padding:0 10px;" title="Inspect all selected tokens (token data + actor)">
      <i class="${escapeAttr(CONFIG.icons.token)}"></i> ${escapeAttr(CONFIG.labels.inspectSelectedToken)}
    </button>
    <button type="button" id="dii-target-btn" style="flex:0 0 auto;width:auto;padding:0 10px;" title="Inspect all targeted tokens (token data + actor)">
      <i class="${escapeAttr(CONFIG.icons.target)}"></i> ${escapeAttr(CONFIG.labels.inspectTargetedToken)}
    </button>
    <button type="button" id="dii-popouts-btn" style="flex:0 0 auto;width:auto;padding:0 10px;" title="Grab images from all open Image Popout windows">
      <i class="${escapeAttr(CONFIG.icons.popouts)}"></i> ${escapeAttr(CONFIG.labels.inspectPopouts)}
    </button>
  </div>

  <div style="${S.statusBar}">
    <div id="dii-summary">${CONFIG.labels.emptyPrompt}</div>
    <div id="dii-lazy-info" style="opacity:0.75;"></div>
  </div>

  <div id="dii-scroll" style="${S.scrollArea}">
    <div id="dii-grid" style="${S.grid}"></div>
    <div id="dii-sentinel" style="height:16px;width:100%;"></div>
  </div>

  <div style="${S.footerBar}">
    <span style="font-size:11px;opacity:0.65;">Grid: ${CONFIG.grid.columns}×${CONFIG.grid.rowsPerPage} (${PAGE_SIZE}/page) • Lazy-loads above ${CONFIG.grid.eagerPages} pages (${EAGER_LIMIT}+ images)</span>
    <button type="button" id="dii-more-btn" style="display:none;flex:0 0 auto;width:auto;font-size:11px;padding:2px 10px;"></button>
  </div>
</div>`;

let resizeObserver = null;
let lazyObserver = null;

await foundry.applications.api.DialogV2.wait({
    window: { title: CONFIG.window.title, icon: CONFIG.window.icon, resizable: true },
    position: { width: CONFIG.window.width, height: CONFIG.window.height },
    content,
    buttons: [
        { action: "close", label: "Close", icon: "fa-solid fa-xmark" }
    ],
    render: (ev, dlg) => {
        globalThis.__diiDialog = dlg;

        const el = dlg.element;
        const wrapEl = el.querySelector("#dii-wrap");
        const headerEl = el.querySelector(".window-header");
        const footerEl = el.querySelector(".form-footer, footer");

        const syncWrapHeight = () => {
            if (!el.isConnected || !wrapEl) return;
            const totalH = el.clientHeight;
            const headerH = headerEl?.offsetHeight ?? 36;
            const footerH = footerEl?.offsetHeight ?? 44;
            const targetH = Math.max(360, totalH - headerH - footerH - 36);
            wrapEl.style.height = `${targetH}px`;
        };
        syncWrapHeight();
        resizeObserver?.disconnect();
        resizeObserver = new ResizeObserver(syncWrapHeight);
        resizeObserver.observe(el);

        const uuidInp = el.querySelector("#dii-uuid-inp");
        const scanBtn = el.querySelector("#dii-scan-btn");
        const historySel = el.querySelector("#dii-history-sel");
        const historyClearBtn = el.querySelector("#dii-history-clear-btn");
        const tokenBtn = el.querySelector("#dii-token-btn");
        const targetBtn = el.querySelector("#dii-target-btn");
        const popoutsBtn = el.querySelector("#dii-popouts-btn");
        const summaryEl = el.querySelector("#dii-summary");
        const lazyInfoEl = el.querySelector("#dii-lazy-info");
        const scrollEl = el.querySelector("#dii-scroll");
        const gridEl = el.querySelector("#dii-grid");
        const sentinelEl = el.querySelector("#dii-sentinel");
        const moreBtn = el.querySelector("#dii-more-btn");

        let currentImages = [];
        let renderedCount = 0;
        let isLazyMode = false;
        let requestSeq = 0; // newest request wins when async lookups overlap

        const syncHistoryDropdown = (activeIndex = -1) => {
            const placeholder = history.length
                ? fmt(CONFIG.labels.historyOptionPrefix, { count: history.length })
                : CONFIG.labels.historyDefaultOption;

            historySel.innerHTML = `<option value="-1">${escapeAttr(placeholder)}</option>` +
                history.map((item, idx) => {
                    const typeBadge = item.docType ? `[${item.docType}] ` : "";
                    const keyShort = String(item.key ?? "").length > 60 ? `${String(item.key).slice(0, 57)}…` : item.key;
                    const suffix = item.kind === "uuid" && item.label !== item.key ? ` (${keyShort})` : "";
                    const display = `${typeBadge}${item.label}${suffix}`;
                    return `<option value="${idx}">${escapeAttr(display)}</option>`;
                }).join("");

            historySel.value = activeIndex >= 0 && activeIndex < history.length ? String(activeIndex) : "-1";
        };

        const updateLazyControls = () => {
            const total = currentImages.length;
            if (!total) {
                lazyInfoEl.textContent = "";
                moreBtn.style.display = "none";
                return;
            }
            if (renderedCount < total) {
                const remaining = total - renderedCount;
                const nextBatch = Math.min(PAGE_SIZE, remaining);
                lazyInfoEl.textContent = fmt(CONFIG.labels.lazyStatus, { shown: renderedCount, total });
                moreBtn.textContent = fmt(CONFIG.labels.loadMoreButton, { count: nextBatch });
                moreBtn.style.display = "inline-block";
            } else {
                lazyInfoEl.textContent = fmt(CONFIG.labels.allLoadedStatus, { total });
                moreBtn.style.display = "none";
            }
        };

        const createCard = (item) => {
            const fileName = displayName(item.src);
            const video = isVideoSrc(item.src);
            const card = document.createElement("div");
            card.style.cssText = S.card;
            card.title = `${truncate(item.src)}\n\nFound in: ${item.sources}`;

            const mediaHtml = video
                ? `<video data-media="1" src="${escapeAttr(item.src)}" muted loop playsinline preload="metadata" style="${S.img}"></video>`
                : `<img data-media="1" src="${escapeAttr(item.src)}" loading="lazy" decoding="async" style="${S.img}" alt="${escapeAttr(fileName)}" />`;

            card.innerHTML = `
                <div data-preview="1" style="${S.thumbBox}" title="${escapeAttr(CONFIG.labels.openPreviewTooltip)}">
                    ${mediaHtml}
                </div>
                <div style="${S.cardFooter}">
                    <span style="${S.fileName}">${escapeAttr(fileName)}</span>
                    <i class="${escapeAttr(CONFIG.icons.copy)}" data-copy="1" style="${S.iconBtn}" title="${escapeAttr(CONFIG.labels.copyPathTooltip)}"></i>
                    <i class="${escapeAttr(CONFIG.icons.chat)}" data-chat="1" style="${S.iconBtn}" title="${escapeAttr(CONFIG.labels.sendToChatTooltip)}"></i>
                </div>
            `;

            const mediaEl = card.querySelector("[data-media]");
            mediaEl.addEventListener("error", () => {
                const box = card.querySelector("[data-preview]");
                box.innerHTML = `<div style="text-align:center;opacity:0.5;padding:6px;font-size:11px;"><i class="${escapeAttr(CONFIG.icons.broken)}" style="font-size:20px;display:block;margin-bottom:4px;"></i>Broken / Unreachable</div>`;
            });

            if (video) {
                // Animated tokens: play on hover only.
                card.addEventListener("mouseenter", () => { mediaEl.play?.().catch(() => { }); });
                card.addEventListener("mouseleave", () => { mediaEl.pause?.(); });
            }

            card.querySelector("[data-preview]").addEventListener("click", () => {
                new foundry.applications.apps.ImagePopout({
                    src: item.src,
                    window: { title: fileName }
                }).render(true);
            });

            const copyBtn = card.querySelector("[data-copy]");
            copyBtn.addEventListener("mouseenter", () => { copyBtn.style.opacity = "1"; });
            copyBtn.addEventListener("mouseleave", () => { copyBtn.style.opacity = "0.75"; });
            copyBtn.addEventListener("click", async (e) => {
                e.stopPropagation();
                try {
                    await game.clipboard.copyPlainText(item.src);
                    ui.notifications.info(fmt(CONFIG.notifications.copied, { src: truncate(item.src, 120) }));
                } catch {
                    ui.notifications.warn(CONFIG.notifications.copyFailed);
                }
            });

            const chatBtn = card.querySelector("[data-chat]");
            chatBtn.addEventListener("mouseenter", () => { chatBtn.style.opacity = "1"; });
            chatBtn.addEventListener("mouseleave", () => { chatBtn.style.opacity = "0.75"; });
            chatBtn.addEventListener("click", async (e) => {
                e.stopPropagation();
                const mediaTag = video
                    ? `<video src="${escapeAttr(item.src)}" controls loop muted playsinline preload="metadata"${CONFIG.chat.videoAutoplay ? " autoplay" : ""} style="max-width:100%;border-radius:4px;"></video>`
                    : `<img src="${escapeAttr(item.src)}" alt="${escapeAttr(fileName)}" style="max-width:100%;border-radius:4px;">`;
                await ChatMessage.create({
                    content: `<figure style="margin:0;text-align:center;">${mediaTag}</figure>`
                });
                ui.notifications.info(CONFIG.notifications.postedToChat);
            });

            return card;
        };

        // The IntersectionObserver only fires on visibility *changes*. If the sentinel is still visible
        // after a batch was appended (tall window), no new event would come, so re-arm the observer.
        const rearmSentinel = () => {
            if (!lazyObserver) return;
            lazyObserver.unobserve(sentinelEl);
            lazyObserver.observe(sentinelEl);
        };

        const appendBatch = (count) => {
            if (renderedCount >= currentImages.length) return;
            const end = Math.min(currentImages.length, renderedCount + count);
            const frag = document.createDocumentFragment();
            for (let i = renderedCount; i < end; i++) {
                frag.appendChild(createCard(currentImages[i]));
            }
            gridEl.appendChild(frag);
            renderedCount = end;
            updateLazyControls();
            if (isLazyMode && renderedCount < currentImages.length) rearmSentinel();
        };

        const renderImageSet = ({ images, label, docType }) => {
            gridEl.innerHTML = "";
            scrollEl.scrollTop = 0;
            currentImages = images;
            renderedCount = 0;

            const safeName = escapeAttr(label);
            const safeType = escapeAttr(docType);

            if (!currentImages.length) {
                isLazyMode = false;
                summaryEl.innerHTML = fmt(CONFIG.labels.noImagesFound, { name: safeName, type: safeType });
                updateLazyControls();
                return;
            }

            summaryEl.innerHTML = fmt(CONFIG.labels.summary, {
                name: safeName,
                type: safeType,
                total: currentImages.length
            });

            // Eagerly render up to 3 pages (108 thumbnails); lazy-load subsequent pages if larger
            isLazyMode = currentImages.length > EAGER_LIMIT;
            appendBatch(isLazyMode ? EAGER_LIMIT : currentImages.length);
        };

        // IntersectionObserver inside the scrollable grid container for automatic lazy loading
        lazyObserver?.disconnect();
        lazyObserver = new IntersectionObserver((entries) => {
            if (!isLazyMode) return;
            if (entries.some(entry => entry.isIntersecting) && renderedCount < currentImages.length) {
                appendBatch(PAGE_SIZE);
            }
        }, {
            root: scrollEl,
            rootMargin: "200px"
        });
        lazyObserver.observe(sentinelEl);

        /**
         * Inspects one or more UUIDs (documents, tokens, folders...). `record: false` keeps the
         * automatic scan on window open out of the history.
         */
        const inspectUuid = async (rawUuids, { record = true } = {}) => {
            const uuids = parseUuids(rawUuids);
            if (!uuids.length) {
                return ui.notifications.warn(CONFIG.notifications.missingUuid);
            }
            uuidInp.value = uuids.join(" ");
            const seq = ++requestSeq;

            const resolved = await Promise.all(uuids.map(async (uuid) => {
                try {
                    return { uuid, doc: await fromUuid(uuid) };
                } catch {
                    return { uuid, doc: null };
                }
            }));
            if (seq !== requestSeq) return; // a newer request started meanwhile

            const ok = resolved.filter(r => r.doc);
            const missing = resolved.filter(r => !r.doc).map(r => r.uuid);

            if (!ok.length) {
                return ui.notifications.error(fmt(CONFIG.notifications.notFound, { uuid: missing.join(", ") }));
            }
            if (missing.length) {
                ui.notifications.warn(fmt(CONFIG.notifications.partialNotFound, {
                    count: missing.length,
                    uuid: missing.join(", ")
                }));
            }

            const docs = ok.map(r => r.doc);
            const images = collectDocumentImages(docs);

            const names = docs.map(d => String(d.name ?? "").trim() || d.documentName || "Document");
            const label = names.length > 3
                ? `${names.slice(0, 3).join(", ")} … (+${names.length - 3})`
                : names.join(", ");
            const docType = Array.from(new Set(docs.map(d => d.documentName || "Document"))).join(" / ");

            if (record) {
                await recordHistory({
                    kind: "uuid",
                    key: ok.map(r => r.uuid).join(" "),
                    label,
                    docType
                });
                if (seq !== requestSeq) return;
                syncHistoryDropdown(0);
            }

            renderImageSet({ images, label, docType });
        };

        const inspectOpenPopouts = async () => {
            const { images, windowTitles } = collectOpenPopoutImages();
            if (!images.length) {
                return ui.notifications.warn(CONFIG.notifications.noOpenPopouts);
            }
            requestSeq++; // invalidate any pending UUID lookup

            uuidInp.value = "";
            const titleSnippet = windowTitles.slice(0, 3).join(", ") + (windowTitles.length > 3 ? "…" : "");
            const label = titleSnippet
                ? `${fmt(CONFIG.labels.popoutGroupLabel, { count: images.length })} — ${titleSnippet}`
                : fmt(CONFIG.labels.popoutGroupLabel, { count: images.length });
            const key = `popouts:${images.length}:${hashString(images.map(i => i.src).sort().join("|"))}`;

            await recordHistory({
                kind: "popouts",
                key,
                label,
                docType: CONFIG.labels.popoutTypeLabel,
                images: images.slice(0, CONFIG.storage.maxSnapshotImages)
            });
            syncHistoryDropdown(0);

            renderImageSet({
                images,
                label,
                docType: CONFIG.labels.popoutTypeLabel
            });
        };

        scanBtn.addEventListener("click", () => inspectUuid(uuidInp.value));
        uuidInp.addEventListener("keydown", (e) => {
            if (e.key === "Enter") {
                e.preventDefault();
                inspectUuid(uuidInp.value);
            }
        });

        tokenBtn.addEventListener("click", () => {
            const uuids = tokenUuids(getControlledTokens());
            if (!uuids.length) return ui.notifications.warn(CONFIG.notifications.noTokenSelected);
            inspectUuid(uuids.join(" "));
        });

        targetBtn.addEventListener("click", () => {
            const uuids = tokenUuids(getTargetedTokens());
            if (!uuids.length) return ui.notifications.warn(CONFIG.notifications.noTokenTargeted);
            inspectUuid(uuids.join(" "));
        });

        popoutsBtn.addEventListener("click", inspectOpenPopouts);

        historySel.addEventListener("change", async () => {
            const idx = Number(historySel.value);
            if (Number.isNaN(idx) || idx < 0 || !history[idx]) return;

            const chosen = foundry.utils.deepClone(history[idx]);
            if (chosen.kind === "uuid") {
                await inspectUuid(chosen.key);
            } else if (chosen.kind === "popouts") {
                requestSeq++;
                uuidInp.value = "";
                await recordHistory(chosen);
                syncHistoryDropdown(0);
                renderImageSet({
                    images: chosen.images ?? [],
                    label: chosen.label,
                    docType: chosen.docType || CONFIG.labels.popoutTypeLabel
                });
            }
        });

        historyClearBtn.addEventListener("click", async () => {
            if (!history.length) return;
            const ok = await foundry.applications.api.DialogV2.confirm({
                window: { title: CONFIG.labels.clearHistoryTitle },
                content: fmt(CONFIG.labels.clearHistoryBody, {
                    count: history.length,
                    user: escapeAttr(game.user.name)
                }),
                rejectClose: false
            });
            if (!ok) return;
            history = [];
            await saveHistory();
            syncHistoryDropdown(-1);
            ui.notifications.info(CONFIG.notifications.historyCleared);
        });

        moreBtn.addEventListener("click", () => appendBatch(PAGE_SIZE));

        syncHistoryDropdown(-1);
        if (defaultUuids.length) inspectUuid(defaultUuids.join(" "), { record: false });
    },
    close: () => {
        resizeObserver?.disconnect();
        lazyObserver?.disconnect();
        globalThis.__diiDialog = null;
    },
    rejectClose: false
});
