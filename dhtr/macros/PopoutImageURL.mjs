const popouts = Array.from(foundry.applications.instances.values())
    .filter(app => app instanceof foundry.applications.apps.ImagePopout || app.element?.classList.contains("image-popout"));

if (!popouts.length) {
    ui.notifications.warn("No open Image Popout window found.");
    return;
}

const getSrc = (app) =>
    app.options?.src
    || app.object
    || app.element?.querySelector("img")?.getAttribute("src")
    || "";

// Take the top-most (last) open ImagePopout
const latest = popouts.at(-1);
const src = getSrc(latest);

if (!src) {
    ui.notifications.warn("Could not determine the image URL from the popout.");
    return;
}

await game.clipboard.copyPlainText(src);
ui.notifications.info(`Copied image URL: ${src}`);