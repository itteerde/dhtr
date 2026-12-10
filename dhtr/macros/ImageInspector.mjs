/**
 * Document Image Inspector (Foundry VTT v14)
 * Resolves any document UUID, recursively extracts all referenced image URLs,
 * and displays them in a 6-column thumbnail grid with lazy batch loading above 3 pages.
 */

const CONFIG = {
    window: {
        title: "Document Image Inspector",
        icon: "fa-solid fa-images",
        width: 960,
        height: 760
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
        emptyPrompt: "Paste a Foundry VTT Document UUID above and click <strong>Inspect</strong>.",
        noImagesFound: "No image references were found inside <strong>{name}</strong> ({type}).",
        summary: "<strong>{name}</strong> <span style=\"opacity:0.7;\">({type})</span> — <strong>{total}</strong> unique image(s) found",
        lazyStatus: "Showing {shown} of {total} (scroll down to load more)",
        allLoadedStatus: "All {total} image(s) loaded",
        loadMoreButton: "Load Next Page (+{count})",
        copyPathTooltip: "Click to copy image path",
        openPreviewTooltip: "Open full-size preview",
        sendToChatTooltip: "Post image to chat"
    },
    icons: {
        scan: "fa-solid fa-magnifying-glass",
        token: "fa-solid fa-user-astronaut",
        copy: "fa-solid fa-copy",
        chat: "fa-solid fa-comment-dots",
        broken: "fa-solid fa-image-slash"
    },
    notifications: {
        missingUuid: "Please enter or paste a Document UUID.",
        notFound: "Could not resolve any document for UUID: {uuid}",
        noTokenSelected: "No token is currently selected on the canvas.",
        copied: "Copied path: {src}",
        postedToChat: "Posted image to chat."
    }
};

const PAGE_SIZE = CONFIG.grid.columns * CONFIG.grid.rowsPerPage; // 36
const EAGER_LIMIT = PAGE_SIZE * CONFIG.grid.eagerPages;         // 108
const IMG_EXT_REGEX = new RegExp(`\\.(?:${CONFIG.imageExtensions.join("|")})(?:[?#][^"'\\s)]*)?$`, "i");
const URL_IN_TEXT_REGEX = /(?:https?:\/\/|\/)?[^\s"'<>()]+?\.(?:webp|png|jpg|jpeg|gif|svg|avif|bmp|tiff)(?:[?#][^\s"'<>()]*)?/gi;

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
 */
const collectDocumentImages = async (doc) => {
    const found = new Map(); // src -> { src, label, sources: Set<string> }
    const visitedDocs = new Set();

    const addImage = (rawSrc, sourceLabel = "Document") => {
        const src = String(rawSrc ?? "").trim();
        if (!src) return;
        if (!found.has(src)) {
            found.set(src, { src, label: sourceLabel, sources: new Set([sourceLabel]) });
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
        if (Array.isArray(val)) {
            val.forEach((item, i) => walkValue(item, `${path}[${i}]`));
            return;
        }
        if (typeof val === "object") {
            for (const [k, v] of Object.entries(val)) {
                if (k === "_id" || k === "_stats" || k === "flags") continue;
                walkValue(v, path ? `${path}.${k}` : k);
            }
        }
    };

    const inspectDoc = async (target, prefix = "") => {
        if (!target) return;
        const docKey = target.uuid ?? `${target.documentName}:${target.id}`;
        if (visitedDocs.has(docKey)) return;
        visitedDocs.add(docKey);

        const docLabel = prefix || target.name || target.documentName || "Document";
        const rawObj = typeof target.toObject === "function" ? target.toObject(false) : target;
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

// Inline styles only — DialogV2 sanitizes out <style> tags
const S = {
    wrap: "display:grid;grid-template-rows:auto auto 1fr auto;gap:10px;height:640px;overflow:hidden;",
    topBar: "display:flex;gap:6px;align-items:center;",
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

const defaultUuid = canvas?.tokens?.controlled?.[0]?.actor?.uuid ?? "";

const content = `
<div id="dii-wrap" style="${S.wrap}">
  <div style="${S.topBar}">
    <input id="dii-uuid-inp" type="text" value="${escapeAttr(defaultUuid)}" placeholder="${escapeAttr(CONFIG.labels.uuidPlaceholder)}" style="flex:1;min-width:0;" />
    <button type="button" id="dii-token-btn" style="flex:0 0 auto;width:auto;padding:0 10px;" title="Use controlled token's Actor UUID">
      <i class="${escapeAttr(CONFIG.icons.token)}"></i> ${escapeAttr(CONFIG.labels.inspectSelectedToken)}
    </button>
    <button type="button" id="dii-scan-btn" style="flex:0 0 auto;width:auto;padding:0 14px;font-weight:bold;">
      <i class="${escapeAttr(CONFIG.icons.scan)}"></i> ${escapeAttr(CONFIG.labels.scanButton)}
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
        const tokenBtn = el.querySelector("#dii-token-btn");
        const scanBtn = el.querySelector("#dii-scan-btn");
        const summaryEl = el.querySelector("#dii-summary");
        const lazyInfoEl = el.querySelector("#dii-lazy-info");
        const scrollEl = el.querySelector("#dii-scroll");
        const gridEl = el.querySelector("#dii-grid");
        const sentinelEl = el.querySelector("#dii-sentinel");
        const moreBtn = el.querySelector("#dii-more-btn");

        let currentImages = [];
        let renderedCount = 0;
        let isLazyMode = false;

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
                }).render(true);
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
                await ChatMessage.create({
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
                doc = await fromUuid(cleaned);
            } catch {
                doc = null;
            }

            if (!doc) {
                return ui.notifications.error(fmt(CONFIG.notifications.notFound, { uuid: cleaned }));
            }

            gridEl.innerHTML = "";
            scrollEl.scrollTop = 0;
            currentImages = await collectDocumentImages(doc);
            renderedCount = 0;

            const docName = escapeAttr(doc.name || doc.id || cleaned);
            const docType = escapeAttr(doc.documentName || "Document");

            if (!currentImages.length) {
                summaryEl.innerHTML = fmt(CONFIG.labels.noImagesFound, { name: docName, type: docType });
                updateLazyControls();
                return;
            }

            summaryEl.innerHTML = fmt(CONFIG.labels.summary, {
                name: docName,
                type: docType,
                total: currentImages.length
            });

            // Eagerly render up to 3 pages (108 thumbnails); lazy-load subsequent pages if larger
            isLazyMode = currentImages.length > EAGER_LIMIT;
            const initialBatch = isLazyMode ? EAGER_LIMIT : currentImages.length;
            appendBatch(initialBatch);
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

        moreBtn.addEventListener("click", () => appendBatch(PAGE_SIZE));

        if (defaultUuid) inspectUuid(defaultUuid);
    },
    close: () => {
        resizeObserver?.disconnect();
        lazyObserver?.disconnect();
    },
    rejectClose: false
});