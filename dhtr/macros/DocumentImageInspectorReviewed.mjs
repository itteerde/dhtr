/**
 * Document Image Inspector (Foundry VTT v14)
 * Resolves any document UUID, selected/targeted tokens, or open ImagePopout windows,
 * displays images in a 6x6 thumbnail grid with lazy loading above 3 pages,
 * and maintains a persistent per-user history of the last 50 inspections.
 */

const CONFIG = {
    storage: {
        flagScope: "world",
        historyFlagKey: "imageInspectorHistory",
        maxHistory: 50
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
    imageExtensions: ["webp", "png", "jpg", "jpeg", "gif", "svg", "avif", "bmp", "tiff"],
    labels: {
        uuidPlaceholder: "Paste Document UUID (e.g. JournalEntry.abc123, Actor.xyz789, Compendium.pack.Item.id)...",
        scanButton: "Inspect",
        inspectSelectedToken: "Selected Token",
        inspectTargetedToken: "Targeted Token",
        inspectPopouts: "Open Popouts",
        historyDefaultOption: "History (0)...",
        historyOptionPrefix: "History ({count})...",
        clearHistoryTooltip: "Clear inspection history",
        emptyPrompt: "Paste a Foundry VTT Document UUID above, or grab images from <strong>Selected Token</strong>, <strong>Targeted Token</strong>, or <strong>Open Popouts</strong>.",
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
        notFound: "Could not resolve any document for UUID: {uuid}",
        noTokenSelected: "No token is currently selected on the canvas.",
        noTokenTargeted: "No token is currently targeted on the canvas.",
        noOpenPopouts: "No open Image Popout windows found.",
        copied: "Copied path: {src}",
        postedToChat: "Posted image to chat.",
        historyCleared: "Inspection history cleared."
    }
};

const PAGE_SIZE = CONFIG.grid.columns * CONFIG.grid.rowsPerPage; // 36
const EAGER_LIMIT = PAGE_SIZE * CONFIG.grid.eagerPages;         // 108
const IMG_EXT_REGEX = new RegExp(`\\.(?:${CONFIG.imageExtensions.join("|")})(?:[?#][^"'\\s)]*)?$`, "i");
const URL_IN_TEXT_REGEX = /(?:https?:\/\/|\/)?[^\s"'<>()&]+?\.(?:webp|png|jpg|jpeg|gif|svg|avif|bmp|tiff)(?:[?#][^\s"'<>()&]*)?/gi;

const fmt = (str, vars = {}) =>
    String(str ?? "").replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? vars[k] : `{${k}}`));

const escapeAttr = str =>
    String(str ?? "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const isLikelyImagePath = (val) => {
    if (typeof val !== "string") return false;
    const trimmed = val.trim();
    if (!trimmed || trimmed.length > 2048) return false;
    if (trimmed.startsWith("data:image/")) return true;
    return IMG_EXT_REGEX.test(trimmed);
};

// Load persistent per-user history
const readHistory = () => {
    const raw = foundry.utils.deepClone(
        game.user.getFlag(CONFIG.storage.flagScope, CONFIG.storage.historyFlagKey) ?? []
    );
    return Array.isArray(raw) ? raw : [];
};

let history = readHistory();

const saveHistory = async () => {
    history = history.slice(0, CONFIG.storage.maxHistory);
    await game.user.setFlag(CONFIG.storage.flagScope, CONFIG.storage.historyFlagKey, history);
};

/**
 * Adds or updates an item at the top of the history list (capped at CONFIG.storage.maxHistory).
 * Item shape:
 * - { kind: "uuid", key: uuid, label: string, docType: string, timestamp: number }
 * - { kind: "popouts", key: string, label: string, docType: string, images: Array<{src, sources}>, timestamp: number }
 */
const recordHistory = async (entry) => {
    history = readHistory();
    const idx = history.findIndex(h => h.kind === entry.kind && h.key === entry.key);
    if (idx !== -1) history.splice(idx, 1);
    history.unshift({ ...entry, timestamp: Date.now() });
    await saveHistory();
};

/**
 * Extracts image URLs from an HTML string (<img src>, inline background-image, or plain asset URLs).
 */
const extractImagesFromHtml = (html, addImage, sourceLabel) => {
    if (typeof html !== "string" || !html.trim()) return;
    const tmp = document.createElement("div");
    tmp.innerHTML = html;

    for (const img of tmp.querySelectorAll("img[src]")) {
        const src = img.getAttribute("src")?.trim();
        if (src) addImage(src, img.getAttribute("alt")?.trim() || sourceLabel);
    }

    for (const el of tmp.querySelectorAll("[style]")) {
        const bg = el.style?.backgroundImage;
        if (!bg || bg === "none") continue;
        const matches = bg.matchAll(/url\((['"]?)(.*?)\1\)/gi);
        for (const m of matches) {
            if (m[2]) addImage(m[2].trim(), sourceLabel);
        }
    }

    for (const match of html.matchAll(URL_IN_TEXT_REGEX)) {
        addImage(match[0], sourceLabel);
    }
};

/**
 * Recursively walks a plain data object and embedded document collections to find all image paths.
 * Guards against cyclic object graphs using a WeakSet.
 */
const collectDocumentImages = async (doc) => {
    const found = new Map(); // src -> { src, sources: Set<string> }
    const visitedDocs = new Set();
    const visitedObjects = new WeakSet();

    const addImage = (rawSrc, sourceLabel = "Document") => {
        const src = String(rawSrc ?? "").trim();
        if (!src) return;
        if (!found.has(src)) {
            found.set(src, { src, sources: new Set([sourceLabel]) });
        } else {
            found.get(src).sources.add(sourceLabel);
        }
    };

    const walkValue = (val, path) => {
        if (!val) return;
        if (typeof val === "string") {
            if (isLikelyImagePath(val)) {
                addImage(val, path);
            } else if (val.includes("<") || val.includes(".")) {
                extractImagesFromHtml(val, addImage, path);
            }
            return;
        }
        if (typeof val !== "object") return;

        // Prevent infinite recursion on circular references
        if (visitedObjects.has(val)) return;
        visitedObjects.add(val);

        if (Array.isArray(val)) {
            val.forEach((item, i) => walkValue(item, `${path}[${i}]`));
            return;
        }

        for (const [k, v] of Object.entries(val)) {
            if (k === "_id" || k === "_stats" || k === "flags" || k === "parent" || k === "collection") continue;
            walkValue(v, path ? `${path}.${k}` : k);
        }
    };

    const inspectDoc = async (target, prefix = "") => {
        if (!target) return;
        const docKey = target.uuid ?? `${target.documentName}:${target.id}`;
        if (visitedDocs.has(docKey)) return;
        visitedDocs.add(docKey);

        const docLabel = prefix || target.name || target.documentName || "Document";
        const rawObj = typeof target.toObject === "function" ? target.toObject(true) : target;
        walkValue(rawObj, docLabel);

        // Explicitly traverse embedded collections (JournalEntry -> pages, Actor -> items/effects, etc.)
        const collections = target.collections ? Object.values(target.collections) : [];
        for (const col of collections) {
            for (const embedded of col) {
                const subLabel = `${docLabel} → ${embedded.name || embedded.documentName}`;
                await inspectDoc(embedded, subLabel);
            }
        }
    };

    await inspectDoc(doc);
    return Array.from(found.values()).map(item => ({
        src: item.src,
        sources: Array.from(item.sources).join(", ")
    }));
};

/**
 * Collects unique image URLs from all currently open ImagePopout windows (AppV2 and legacy AppV1).
 */
const collectOpenPopoutImages = () => {
    const allApps = [
        ...foundry.applications.instances.values(),
        ...Object.values(ui.windows ?? {})
    ];
    const popouts = allApps.filter(
        app => app instanceof foundry.applications.apps.ImagePopout || app.element?.classList?.contains("image-popout")
    );

    const found = new Map(); // src -> { src, titles: Set<string> }
    const windowTitles = [];

    for (const app of popouts) {
        const src = String(
            app.options?.src
            || app.object
            || app.element?.querySelector("img")?.getAttribute("src")
            || ""
        ).trim();
        if (!src) continue;

        const winTitle = String(app.title || app.options?.window?.title || "").trim()
            || src.split("/").pop()?.split("?")[0]
            || "Image Popout";

        if (!windowTitles.includes(winTitle)) windowTitles.push(winTitle);

        if (!found.has(src)) {
            found.set(src, { src, titles: new Set([winTitle]) });
        } else {
            found.get(src).titles.add(winTitle);
        }
    }

    return {
        images: Array.from(found.values()).map(item => ({
            src: item.src,
            sources: Array.from(item.titles).join(", ")
        })),
        windowTitles
    };
};

// Inline styles only — DialogV2 sanitizes out <style> tags
const S = {
    wrap: "display:grid;grid-template-rows:auto auto auto 1fr auto;gap:8px;height:100%;min-height:420px;overflow:hidden;",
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

// Prioritize controlled (selected) token, then fall back to first targeted token
const defaultUuid = canvas?.tokens?.controlled?.[0]?.actor?.uuid
    ?? game.user?.targets?.first()?.actor?.uuid
    ?? "";

const content = `
<div id="dii-wrap" style="${S.wrap}">
  <div style="${S.topBar}">
    <input id="dii-uuid-inp" type="text" value="${escapeAttr(defaultUuid)}" placeholder="${escapeAttr(CONFIG.labels.uuidPlaceholder)}" style="flex:1;min-width:0;" />
    <button type="button" id="dii-scan-btn" style="flex:0 0 auto;width:auto;padding:0 12px;font-weight:bold;">
      <i class="${escapeAttr(CONFIG.icons.scan)}"></i> ${escapeAttr(CONFIG.labels.scanButton)}
    </button>
  </div>

  <div style="${S.historyBar}">
    <select id="dii-history-sel" style="flex:1;min-width:0;"></select>
    <button type="button" id="dii-history-clear-btn" style="flex:0 0 auto;width:auto;padding:0 8px;" title="${escapeAttr(CONFIG.labels.clearHistoryTooltip)}">
      <i class="${escapeAttr(CONFIG.icons.historyClear)}"></i>
    </button>
    <button type="button" id="dii-token-btn" style="flex:0 0 auto;width:auto;padding:0 10px;" title="Use controlled token's Actor UUID">
      <i class="${escapeAttr(CONFIG.icons.token)}"></i> ${escapeAttr(CONFIG.labels.inspectSelectedToken)}
    </button>
    <button type="button" id="dii-target-btn" style="flex:0 0 auto;width:auto;padding:0 10px;" title="Use targeted token's Actor UUID">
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

let lazyObserver = null;

await foundry.applications.api.DialogV2.wait({
    window: { title: CONFIG.window.title, icon: CONFIG.window.icon, resizable: true },
    position: { width: CONFIG.window.width, height: CONFIG.window.height },
    content,
    buttons: [
        { action: "close", label: "Close", icon: "fa-solid fa-xmark" }
    ],
    render: (ev, dlg) => {
        const el = dlg?.element ?? dlg;
        const winContent = el.querySelector(".window-content");
        if (winContent) {
            winContent.style.display = "flex";
            winContent.style.flexDirection = "column";
            winContent.style.minHeight = "0";
        }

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

        const syncHistoryDropdown = (activeIndex = -1) => {
            const placeholder = history.length
                ? fmt(CONFIG.labels.historyOptionPrefix, { count: history.length })
                : CONFIG.labels.historyDefaultOption;

            historySel.innerHTML = `<option value="-1">${escapeAttr(placeholder)}</option>` +
                history.map((item, idx) => {
                    const typeBadge = item.docType ? `[${item.docType}] ` : "";
                    const suffix = item.kind === "uuid" && item.label !== item.key ? ` (${item.key})` : "";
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
            const fileName = item.src.split("/").pop()?.split("?")[0] || item.src;
            const card = document.createElement("div");
            card.style.cssText = S.card;
            card.title = `${item.src}\n\nFound in: ${item.sources}`;

            card.innerHTML = `
                <div data-preview="1" style="${S.thumbBox}" title="${escapeAttr(CONFIG.labels.openPreviewTooltip)}">
                    <img src="${escapeAttr(item.src)}" loading="lazy" decoding="async" style="${S.img}" alt="${escapeAttr(fileName)}" />
                </div>
                <div style="${S.cardFooter}">
                    <span style="${S.fileName}">${escapeAttr(fileName)}</span>
                    <i class="${escapeAttr(CONFIG.icons.copy)}" data-copy="1" style="${S.iconBtn}" title="${escapeAttr(CONFIG.labels.copyPathTooltip)}"></i>
                    <i class="${escapeAttr(CONFIG.icons.chat)}" data-chat="1" style="${S.iconBtn}" title="${escapeAttr(CONFIG.labels.sendToChatTooltip)}"></i>
                </div>
            `;

            const imgEl = card.querySelector("img");
            imgEl.addEventListener("error", () => {
                const box = card.querySelector("[data-preview]");
                box.innerHTML = `<div style="text-align:center;opacity:0.5;padding:6px;font-size:11px;"><i class="${escapeAttr(CONFIG.icons.broken)}" style="font-size:20px;display:block;margin-bottom:4px;"></i>Broken / Unreachable</div>`;
            });

            card.querySelector("[data-preview]").addEventListener("click", () => {
                new foundry.applications.apps.ImagePopout({
                    src: item.src,
                    window: { title: fileName }
                }).render({ force: true });
            });

            const copyBtn = card.querySelector("[data-copy]");
            copyBtn.addEventListener("mouseenter", () => { copyBtn.style.opacity = "1"; });
            copyBtn.addEventListener("mouseleave", () => { copyBtn.style.opacity = "0.75"; });
            copyBtn.addEventListener("click", async (e) => {
                e.stopPropagation();
                await game.clipboard.copyPlainText(item.src);
                ui.notifications.info(fmt(CONFIG.notifications.copied, { src: item.src }));
            });

            const chatBtn = card.querySelector("[data-chat]");
            chatBtn.addEventListener("mouseenter", () => { chatBtn.style.opacity = "1"; });
            chatBtn.addEventListener("mouseleave", () => { chatBtn.style.opacity = "0.75"; });
            chatBtn.addEventListener("click", async (e) => {
                e.stopPropagation();
                await foundry.documents.ChatMessage.create({
                    content: `<figure style="margin:0;text-align:center;"><img src="${escapeAttr(item.src)}" alt="${escapeAttr(fileName)}" style="max-width:100%;border-radius:4px;"></figure>`
                });
                ui.notifications.info(CONFIG.notifications.postedToChat);
            });

            return card;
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
        };

        const renderImageSet = ({ images, label, docType }) => {
            gridEl.innerHTML = "";
            scrollEl.scrollTop = 0;
            currentImages = images;
            renderedCount = 0;

            const safeName = escapeAttr(label);
            const safeType = escapeAttr(docType);

            if (!currentImages.length) {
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
            const initialBatch = isLazyMode ? EAGER_LIMIT : currentImages.length;
            appendBatch(initialBatch);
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

        const inspectUuid = async (rawUuid) => {
            // Strip @UUID[...]{...} wrapper if user pasted a Foundry content link
            const cleaned = String(rawUuid ?? "")
                .trim()
                .replace(/^@UUID\[([^\]]+)\](?:\{[^}]*\})?$/i, "$1")
                .trim();

            if (!cleaned) {
                return ui.notifications.warn(CONFIG.notifications.missingUuid);
            }
            uuidInp.value = cleaned;

            let doc = null;
            try {
                doc = await foundry.utils.fromUuid(cleaned);
            } catch {
                doc = null;
            }

            if (!doc) {
                return ui.notifications.error(fmt(CONFIG.notifications.notFound, { uuid: cleaned }));
            }

            const images = await collectDocumentImages(doc);
            const label = String(doc.name ?? "").trim() || cleaned;
            const docType = doc.documentName || "Document";

            await recordHistory({
                kind: "uuid",
                key: cleaned,
                label,
                docType
            });
            syncHistoryDropdown(0);

            renderImageSet({ images, label, docType });
        };

        const inspectOpenPopouts = async () => {
            const { images, windowTitles } = collectOpenPopoutImages();
            if (!images.length) {
                return ui.notifications.warn(CONFIG.notifications.noOpenPopouts);
            }

            uuidInp.value = "";
            const titleSnippet = windowTitles.slice(0, 3).join(", ") + (windowTitles.length > 3 ? "…" : "");
            const label = titleSnippet
                ? `${fmt(CONFIG.labels.popoutGroupLabel, { count: images.length })} — ${titleSnippet}`
                : fmt(CONFIG.labels.popoutGroupLabel, { count: images.length });
            const key = images.map(i => i.src).sort().join("|");

            await recordHistory({
                kind: "popouts",
                key,
                label,
                docType: CONFIG.labels.popoutTypeLabel,
                images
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
            const actorUuid = canvas?.tokens?.controlled?.[0]?.actor?.uuid;
            if (!actorUuid) return ui.notifications.warn(CONFIG.notifications.noTokenSelected);
            uuidInp.value = actorUuid;
            inspectUuid(actorUuid);
        });

        targetBtn.addEventListener("click", () => {
            const targetToken = game.user?.targets?.first();
            const actorUuid = targetToken?.actor?.uuid;
            if (!actorUuid) return ui.notifications.warn(CONFIG.notifications.noTokenTargeted);
            uuidInp.value = actorUuid;
            inspectUuid(actorUuid);
        });

        popoutsBtn.addEventListener("click", inspectOpenPopouts);

        historySel.addEventListener("change", async () => {
            const idx = Number(historySel.value);
            if (Number.isNaN(idx) || idx < 0 || !history[idx]) return;

            const chosen = foundry.utils.deepClone(history[idx]);
            if (chosen.kind === "uuid") {
                await inspectUuid(chosen.key);
            } else if (chosen.kind === "popouts") {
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
                })
            });
            if (!ok) return;
            history = [];
            await saveHistory();
            syncHistoryDropdown(-1);
            ui.notifications.info(CONFIG.notifications.historyCleared);
        });

        moreBtn.addEventListener("click", () => appendBatch(PAGE_SIZE));

        syncHistoryDropdown(-1);
        if (defaultUuid) inspectUuid(defaultUuid);
    },
    close: () => {
        lazyObserver?.disconnect();
    },
    rejectClose: false
});