/**
 * Zoom & Pan Overlay for GM-shared Images (Foundry VTT v13/v14+)
 * - Intercepts Escape in the capture phase so Foundry does NOT close the GM's window.
 * - Includes Reset (100% view) via button, right-click, or 'R' key.
 * 
 * icons/tools/scribal/magnifying-glass.webp
 */
(() => {
    const existing = document.getElementById("gm-asset-zoom-overlay");
    if (existing) {
        existing.remove();
        return;
    }

    // 1. Find the active ImagePopout or Image Journal sheet
    const selectors = [
        ".image-popout img",
        ".journal-image img",
        ".application.image-popout img",
        ".window-app.image-popout img"
    ];

    const matches = Array.from(document.querySelectorAll(selectors.join(",")))
        .filter(img => img.src && img.offsetParent !== null);

    if (!matches.length) {
        ui.notifications.warn("No shared image popout is currently open.");
        return;
    }

    const targetImg = matches[matches.length - 1];
    const imgSrc = targetImg.currentSrc || targetImg.src;

    // 2. Build fullscreen zoom/pan overlay
    const overlay = document.createElement("div");
    overlay.id = "gm-asset-zoom-overlay";
    Object.assign(overlay.style, {
        position: "fixed",
        inset: "0",
        zIndex: "99999",
        background: "rgba(0, 0, 0, 0.9)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
        cursor: "grab",
        userSelect: "none"
    });

    const img = document.createElement("img");
    img.src = imgSrc;
    Object.assign(img.style, {
        maxWidth: "95vw",
        maxHeight: "95vh",
        transformOrigin: "center center",
        transition: "transform 0.08s ease-out",
        willChange: "transform",
        pointerEvents: "none"
    });

    // 3. Control bar
    const controls = document.createElement("div");
    Object.assign(controls.style, {
        position: "fixed",
        bottom: "16px",
        left: "50%",
        transform: "translateX(-50%)",
        display: "flex",
        alignItems: "center",
        gap: "10px",
        color: "#eee",
        background: "rgba(0, 0, 0, 0.78)",
        border: "1px solid rgba(255, 255, 255, 0.25)",
        padding: "6px 12px",
        borderRadius: "6px",
        fontSize: "13px",
        fontFamily: "var(--font-primary, sans-serif)",
        zIndex: "100000"
    });

    const makeBtn = (label) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.textContent = label;
        Object.assign(btn.style, {
            background: "rgba(255, 255, 255, 0.15)",
            color: "#fff",
            border: "1px solid rgba(255, 255, 255, 0.3)",
            borderRadius: "4px",
            padding: "4px 10px",
            cursor: "pointer",
            fontSize: "12px"
        });
        return btn;
    };

    const resetBtn = makeBtn("Reset (R)");
    const closeBtn = makeBtn("Back to Window (Esc)");
    const hint = document.createElement("span");
    hint.textContent = "Scroll: Zoom | Drag: Pan | Right-click: Reset";

    controls.append(hint, resetBtn, closeBtn);
    overlay.append(img, controls);
    document.body.appendChild(overlay);

    // 4. Zoom & Pan state
    let scale = 1.0;
    let translateX = 0;
    let translateY = 0;
    let isDragging = false;
    let startX = 0;
    let startY = 0;

    const updateTransform = () => {
        img.style.transform = `translate(${translateX}px, ${translateY}px) scale(${scale})`;
    };

    const resetView = () => {
        scale = 1.0;
        translateX = 0;
        translateY = 0;
        updateTransform();
    };

    updateTransform();

    // Scroll wheel to zoom
    overlay.addEventListener("wheel", (e) => {
        e.preventDefault();
        e.stopPropagation();
        const zoomStep = e.deltaY < 0 ? 1.15 : 0.87;
        scale = Math.min(Math.max(scale * zoomStep, 0.5), 10);
        updateTransform();
    }, { passive: false });

    // Drag to pan
    overlay.addEventListener("mousedown", (e) => {
        if (e.button !== 0 || e.target.closest("button")) return;
        isDragging = true;
        startX = e.clientX - translateX;
        startY = e.clientY - translateY;
        overlay.style.cursor = "grabbing";
    });

    const onMouseMove = (e) => {
        if (!isDragging) return;
        translateX = e.clientX - startX;
        translateY = e.clientY - startY;
        updateTransform();
    };

    const onMouseUp = () => {
        isDragging = false;
        overlay.style.cursor = "grab";
    };

    // Right-click resets zoom
    overlay.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        e.stopPropagation();
        resetView();
    });

    // Close & cleanup (leaves GM window open)
    const closeOverlay = () => {
        overlay.remove();
        window.removeEventListener("mousemove", onMouseMove);
        window.removeEventListener("mouseup", onMouseUp);
        window.removeEventListener("keydown", onKeyDown, true);
    };

    // Capture-phase keydown handler to block Foundry from seeing Escape
    const onKeyDown = (e) => {
        if (e.key === "Escape" || e.key.toLowerCase() === "q") {
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            closeOverlay();
        } else if (e.key.toLowerCase() === "r") {
            e.preventDefault();
            e.stopPropagation();
            resetView();
        }
    };

    resetBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        resetView();
    });

    closeBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        closeOverlay();
    });

    overlay.addEventListener("dblclick", (e) => {
        if (!e.target.closest("button")) {
            e.stopPropagation();
            closeOverlay();
        }
    });

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    window.addEventListener("keydown", onKeyDown, true);
})();