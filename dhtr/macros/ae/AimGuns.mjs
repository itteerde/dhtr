/**
 * Foundry VTT v14 Aiming Region Macro
 * - Click: Toggle the configured aiming region (type + range + offsetAngle) on the selected token.
 * - Shift + Click: Remove ALL aiming regions attached to the selected token.
 */

const CONFIG = {
    templateType: "cone", // "cone", "ray", "circle", or "rect"
    range: 300,           // Distance in scene grid units (e.g. ft / m)
    coneAngle: 53,        // Width of cone in degrees (ignored for circle/ray/rect)
    offsetAngle: 90,      // Relative to token facing: 0 = ahead, 90 = right, 180 = behind, 270 = left
    fillColor: game.user.color?.toString() ?? "#ff0000",
    displayMeasurements: true, // true = show range and angle labels (like Measured Template mode)
    // Grid highlighting mode (falls back to smooth vector fill on gridless scenes):
    // - "grid"     (CONST.REGION_HIGHLIGHT_MODES.GRID): Highlights grid spaces using Measured Template rules
    // - "coverage" (CONST.REGION_HIGHLIGHT_MODES.COVERAGE): Highlights grid spaces based on shape coverage
    // - "none"     (CONST.REGION_HIGHLIGHT_MODES.NONE): Smooth geometric vector shape only, no grid snap
    highlightMode: CONST.REGION_HIGHLIGHT_MODES?.GRID ?? "coverage"
};

// Foundry's 0° points South (down). Set to 180 for standard top-down tokens drawn facing North (up).
const ARTWORK_FACING_OFFSET = 90;

// ============================================================================
// 1. Singleton Hook Manager (Self-contained in macro)
// ============================================================================
window._aimingRegionManager = window._aimingRegionManager || {};
window._aimingRegionManager.deletingIds = window._aimingRegionManager.deletingIds || new Set();

window._aimingRegionManager.rotatePoint = function (px, py, ox, oy, angleDeg) {
    const rad = Math.toRadians(angleDeg);
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const dx = px - ox;
    const dy = py - oy;
    return [
        ox + (dx * cos - dy * sin),
        oy + (dx * sin + dy * cos)
    ];
};

window._aimingRegionManager.resolveTokenTransform = function (tokenDoc, changes = {}) {
    const lastWaypoint = changes.movement?.waypoints?.at(-1);

    const x = changes.x ?? lastWaypoint?.x ?? tokenDoc._source?.x ?? tokenDoc.x;
    const y = changes.y ?? lastWaypoint?.y ?? tokenDoc._source?.y ?? tokenDoc.y;
    const rotation = changes.rotation ?? lastWaypoint?.rotation ?? tokenDoc._source?.rotation ?? tokenDoc.rotation ?? 0;

    return { x, y, rotation };
};

window._aimingRegionManager.buildShapeData = function (tokenDoc, cfg, changes = {}) {
    const scene = tokenDoc.parent;
    const gridSize = scene.grid.size;
    const gridDistance = scene.grid.distance;

    const { x, y, rotation: facing } = this.resolveTokenTransform(tokenDoc, changes);

    const cx = x + (tokenDoc.width * gridSize) / 2;
    const cy = y + (tokenDoc.height * gridSize) / 2;

    const rotation = (((facing + ARTWORK_FACING_OFFSET + cfg.offsetAngle) % 360) + 360) % 360;
    const distancePixels = (cfg.range / gridDistance) * gridSize;

    switch (cfg.templateType) {
        case "circle":
            return [{
                type: "circle",
                x: cx,
                y: cy,
                radius: distancePixels
            }];

        case "cone":
            return [{
                type: "cone",
                x: cx,
                y: cy,
                radius: distancePixels,
                angle: cfg.coneAngle,
                rotation: rotation
            }];

        case "ray": {
            const halfW = gridSize / 2;
            const [rx, ry] = this.rotatePoint(cx - halfW, cy, cx, cy, rotation);
            return [{
                type: "rectangle",
                x: rx,
                y: ry,
                width: gridSize,
                height: distancePixels,
                rotation: rotation
            }];
        }

        case "rect": {
            const halfW = distancePixels / 2;
            const [rx, ry] = this.rotatePoint(cx - halfW, cy, cx, cy, rotation);
            return [{
                type: "rectangle",
                x: rx,
                y: ry,
                width: distancePixels,
                height: distancePixels,
                rotation: rotation
            }];
        }

        default:
            throw new Error(`Unsupported templateType: ${cfg.templateType}`);
    }
};

window._aimingRegionManager.safeDeleteRegions = async function (scene, ids) {
    if (!scene || !ids?.length) return;

    const toDelete = ids.filter(id => scene.regions.has(id) && !this.deletingIds.has(id));
    if (!toDelete.length) return;

    toDelete.forEach(id => this.deletingIds.add(id));
    try {
        await scene.deleteEmbeddedDocuments("Region", toDelete);
    } catch (err) {
        if (!err?.message?.includes("does not exist")) throw err;
    } finally {
        toDelete.forEach(id => this.deletingIds.delete(id));
    }
};

window._aimingRegionManager.syncTokenRegions = async function (tokenDoc, changes = {}) {
    const scene = tokenDoc.parent;
    if (!scene) return;

    const attachedRegions = scene.regions.filter(
        r => r.getFlag("world", "aimingRegion")?.tokenUuid === tokenDoc.uuid
    );
    if (!attachedRegions.length) return;

    const updates = attachedRegions
        .filter(r => scene.regions.has(r.id) && !this.deletingIds.has(r.id))
        .map(region => {
            const cfg = region.getFlag("world", "aimingRegion");
            return {
                _id: region.id,
                shapes: window._aimingRegionManager.buildShapeData(tokenDoc, cfg, changes)
            };
        });

    if (updates.length) {
        await scene.updateEmbeddedDocuments("Region", updates);
    }
};

window._aimingRegionManager.cleanupTokenRegions = async function (tokenDoc) {
    const scene = tokenDoc.parent;
    if (!scene) return;

    const attachedIds = scene.regions
        .filter(r => r.getFlag("world", "aimingRegion")?.tokenUuid === tokenDoc.uuid)
        .map(r => r.id);

    await this.safeDeleteRegions(scene, attachedIds);
};

if (!window._aimingRegionManager.hooksRegistered) {
    window._aimingRegionManager.hooksRegistered = true;

    Hooks.on("updateToken", async (tokenDoc, changes, options, userId) => {
        if (game.user.id !== userId) return;
        if (!("x" in changes || "y" in changes || "rotation" in changes || "movement" in changes)) return;
        await window._aimingRegionManager.syncTokenRegions(tokenDoc, changes);
    });

    Hooks.on("deleteToken", async (tokenDoc, options, userId) => {
        if (game.user.id !== userId) return;
        await window._aimingRegionManager.cleanupTokenRegions(tokenDoc);
    });
}

// ============================================================================
// 2. Macro Execution Logic
// ============================================================================
(async () => {
    const controlled = canvas.tokens.controlled;
    if (controlled.length !== 1) {
        ui.notifications.warn("Please select exactly one token.");
        return;
    }

    const token = controlled[0];
    const tokenDoc = token.document;
    const scene = canvas.scene;

    const { KeyboardManager } = foundry.helpers.interaction;
    const isShiftHeld = Boolean(
        event?.shiftKey || game.keyboard?.isModifierActive(KeyboardManager.MODIFIER_KEYS.SHIFT)
    );

    // Shift + Click: Remove ALL aiming regions on this token
    if (isShiftHeld) {
        const allAttachedIds = scene.regions
            .filter(r => r.getFlag("world", "aimingRegion")?.tokenUuid === tokenDoc.uuid)
            .map(r => r.id);

        if (!allAttachedIds.length) {
            ui.notifications.info(`${token.name} has no aiming regions to remove.`);
            return;
        }

        await window._aimingRegionManager.safeDeleteRegions(scene, allAttachedIds);
        ui.notifications.info(`Cleared ${allAttachedIds.length} aiming region(s) from ${token.name}.`);
        return;
    }

    // Normal Click: Toggle the specific { templateType, range, offsetAngle } region
    const existingRegion = scene.regions.find(r => {
        const flag = r.getFlag("world", "aimingRegion");
        return flag
            && flag.tokenUuid === tokenDoc.uuid
            && flag.templateType === CONFIG.templateType
            && flag.range === CONFIG.range
            && flag.offsetAngle === CONFIG.offsetAngle;
    });

    if (existingRegion) {
        await window._aimingRegionManager.safeDeleteRegions(scene, [existingRegion.id]);
        ui.notifications.info(`Removed ${CONFIG.templateType} (${CONFIG.range}${scene.grid.units}, ${CONFIG.offsetAngle}°) from ${token.name}.`);
        return;
    }

    const flagData = {
        tokenUuid: tokenDoc.uuid,
        templateType: CONFIG.templateType,
        range: CONFIG.range,
        coneAngle: CONFIG.coneAngle,
        offsetAngle: CONFIG.offsetAngle
    };

    const regionData = {
        name: `${token.name} - ${CONFIG.templateType} (${CONFIG.range}${scene.grid.units})`,
        color: CONFIG.fillColor,
        displayMeasurements: CONFIG.displayMeasurements,
        highlightMode: CONFIG.highlightMode,
        shapes: window._aimingRegionManager.buildShapeData(tokenDoc, flagData),
        visibility: CONST.REGION_VISIBILITY.ALWAYS,
        flags: {
            world: {
                aimingRegion: flagData
            }
        }
    };

    await scene.createEmbeddedDocuments("Region", [regionData]);
    ui.notifications.info(`Added ${CONFIG.templateType} (${CONFIG.range}${scene.grid.units}, ${CONFIG.offsetAngle}°) to ${token.name}.`);
})();