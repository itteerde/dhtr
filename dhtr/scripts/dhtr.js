var start_time = performance.now();
console.log("tablerules is loading.");

const MODULE_SCOPE = "dhtr";

class TRUtils {

    static isDebugEnabled() {
        return (game.settings.get(MODULE_SCOPE, "logLevel") >= 3);
    }

    static registerSettings() {
        game.settings.register(MODULE_SCOPE, 'isEnabled', {
            name: "Enable Tablerules",
            hint: "Enables Tablerules Module changes. If we ever implement this disabling this setting will make all other Tablerules settings be ignored and return the stuff that has settings configured return to what it is without the Module. This has no effect as of now, and might just get removed instead of being implemented in the future.",
            scope: 'world',
            config: true,
            default: true,
            type: Boolean,
            requiresReload: true
        });

        game.settings.register(MODULE_SCOPE, "whispersIncludeGM", {
            name: "Whispers, add GM",
            hint: "adds the GM to all whispered chat messages",
            scope: "world",
            config: true,
            default: true,
            type: Boolean,
            requiresReload: true
        });

        game.settings.register(MODULE_SCOPE, "modifyDefaultVolumes", {
            name: "Modify Default Volumes",
            hint: "modified the core default volumes, if enabled the Module checks the current settings and adjusts them to the configured below values if they are at assumed core default values.",
            scope: "world",
            config: true,
            default: true,
            type: Boolean,
            requiresReload: true
        });

        game.settings.register(MODULE_SCOPE, "globalPlaylistVolume", {
            name: "globalPlaylistVolume default overwrite value",
            hint: "if Modify Default Volumes is enabled this overwrites the core default",
            scope: "world",
            config: true,
            default: 0.1,
            type: Number,
            requiresReload: true
        });

        game.settings.register(MODULE_SCOPE, "globalAmbientVolume", {
            name: "globalAmbientVolume default overwrite value",
            hint: "if Modify Default Volumes is enabled this overwrites the core default",
            scope: "world",
            config: true,
            default: 0.1,
            type: Number,
            requiresReload: true
        });

        game.settings.register(MODULE_SCOPE, "globalInterfaceVolume", {
            name: "globalInterfaceVolume default overwrite value",
            hint: "if Modify Default Volumes is enabled this overwrites the core default",
            scope: "world",
            config: true,
            default: 0.1,
            type: Number,
            requiresReload: true
        });

        game.settings.register(MODULE_SCOPE, "modifyChatBubbles", {
            name: "modify the default for Chat Bubbles",
            hint: "modifies the default for Chat Bubbles. Users can still overwrite this changed default.",
            scope: "world",
            config: true,
            default: true,
            type: Boolean,
            requiresReload: true
        });

        game.settings.register(MODULE_SCOPE, "chatBubbles", {
            name: "chatBubbles default overwrite",
            hint: "if Modify Chat Bubbles is enabled, overwrite the default setting for displaying chat Bubbles",
            scope: "world",
            config: true,
            default: true,
            type: Boolean,
            requiresReload: true
        });

        game.settings.register(MODULE_SCOPE, "chatBubblesPan", {
            name: "chatBubbles Pan default overwrite",
            hint: "if Modify Chat Bubbles is enabled, overwrite the default setting for displaying chat Bubbles",
            scope: "world",
            config: true,
            default: false,
            type: Boolean,
            requiresReload: true
        });

        game.settings.register(MODULE_SCOPE, "logLevel", {
            name: "Log Level",
            hint: "The Module's own log level. By default FVTT and the module don't log debug and info. Set to error for normal operation and debug for development.",
            scope: 'world',
            config: true,
            default: "error",
            type: Number,
            choices: {
                0: "error",
                1: "warning",
                2: "info",
                3: "debug"
            },
            requiresReload: true
        });

        game.settings.register(MODULE_SCOPE, 'logOwn', {
            name: "Use own logging function.",
            hint: "Enable to log using own logging method. Disable for play and enable for development if debugging (with Log Level set to debug above).",
            scope: 'world',
            config: true,
            default: false,
            type: Boolean,
            requiresReload: true
        });
    }

}

class Tablerules {

    static config = {
        loglevel: 0,
        logOwn: false
    }

    static log(level, message) {
        let levelstring;

        switch (level) {
            case 0:
                levelstring = "ERROR";
                break;
            case 1:
                levelstring = "WARNING";
                break;
            case 2:
                levelstring = "INFO";
                break;
            case 3:
                levelstring = "DEBUG";
                break;
            default:
                console.error("No logging level set.");
                console.error(message);
        }

        if (typeof message === "object") {
            console.log(message);
        } else {
            console.log({ message: "Tablerules | " + levelstring + ":" + message, obj: typeof message === "object" ? message : null });
        }
    }

    static debug(message) {
        if (Tablerules.config.loglevel < 3)
            return;
        if (Tablerules.config.logOwn) {
            Tablerules.log(3, message);
        } else {
            console.debug(message);
        }
    }

    static error(message) {
        if (Tablerules.config.logOwn) {
            Tablerules.log(0, message);
        } else {
            console.error(message);
        }
    }

    static warn(message) {
        if (Tablerules.config.loglevel < 1)
            return;
        if (Tablerules.config.logOwn) {
            Tablerules.log(1, message);
        } else {
            console.warn(message);
        }
    }

    static info(message) {
        if (Tablerules.config.loglevel < 2)
            return;
        if (Tablerules.config.logOwn) {
            Tablerules.log(2, message);
        } else {
            console.info(message);
        }
    }
}

Hooks.on('init', () => {
    TRUtils.registerSettings();

});


Hooks.on("preCreateChatMessage", (messageDoc, rawMessageData, context, userId) => {

    if (!game.settings.get(MODULE_SCOPE, "whispersIncludeGM") || !game.settings.get(MODULE_SCOPE, "isEnabled")) {
        return;
    }

    const gmWhisperIds = ChatMessage.getWhisperRecipients("gm").map(i => i.id) // get all gm ids in the world
    let whisperArray = foundry.utils.duplicate(messageDoc.whisper) // Copy our array out
    if (whisperArray.length === 0) return // Not a whisper if there's no whisper ids


    for (let gmId of gmWhisperIds) {// Push each gm id into the array of whisper ids
        if (gmId === game.user.id) continue // You never include yourself in the whisper so this would erronously add yourself causing the "we changed the array! trigger later on"
        if (!whisperArray.includes(gmId)) {
            whisperArray.push(gmId)
        }
    }

    if (whisperArray.length !== messageDoc.whisper.length) { //only modify if needed
        let userListString = ""
        for (let userId of messageDoc.whisper) {
            userListString = userListString + game.users.get(userId).name + ", "
        }
        userListString = userListString.slice(0, -2)

        messageDoc.updateSource({
            content: `${messageDoc.content}`,//<br>Original Whisper Recipients: ${userListString}`,
            whisper: whisperArray
        })
    }
});

Hooks.on("ready", function () {
    console.log("Tablerules hooked onto ready.");

    Tablerules.config.loglevel = game.settings.get(MODULE_SCOPE, "logLevel");
    Tablerules.config.logOwn = game.settings.get(MODULE_SCOPE, "logOwn");

    if (game.settings.get(MODULE_SCOPE, "modifyDefaultVolumes")) {
        if (Array.from(game.settings.settings, ([key, value]) => ({ key, value })).find(e => e.key === "core.globalPlaylistVolume").value.default === game.settings.get("core", "globalPlaylistVolume")) {
            game.settings.set("core", "globalPlaylistVolume", game.user.flags?.world?.globalPlaylistVolume ?? game.settings.get(MODULE_SCOPE, "globalPlaylistVolume"));
        }

        if (Array.from(game.settings.settings, ([key, value]) => ({ key, value })).find(e => e.key === "core.globalAmbientVolume").value.default === game.settings.get("core", "globalAmbientVolume")) {
            game.settings.set("core", "globalAmbientVolume", game.user.flags?.world?.globalAmbientVolume ?? game.settings.get(MODULE_SCOPE, "globalAmbientVolume"));
        }

        if (Array.from(game.settings.settings, ([key, value]) => ({ key, value })).find(e => e.key === "core.globalInterfaceVolume").value.default === game.settings.get("core", "globalInterfaceVolume")) {
            game.settings.set("core", "globalInterfaceVolume", game.user.flags?.world?.globalInterfaceVolume ?? game.settings.get(MODULE_SCOPE, "globalInterfaceVolume"));
        }

        //ui.sidebar.tabs.playlists.render(); // workaround for v13. Did not test if the settings work with all sidebar states yet.
    }

    if (game.settings.get(MODULE_SCOPE, "modifyChatBubbles")) {
        if (Array.from(game.settings.settings, ([key, value]) => ({ key, value })).find(e => e.key === "core.chatBubbles").value.default === game.settings.get("core", "chatBubbles")) {
            game.settings.set("core", "chatBubbles", game.user.flags?.world?.globalInterfaceVolume ?? game.settings.get(MODULE_SCOPE, "chatBubbles"));
        }

        if (Array.from(game.settings.settings, ([key, value]) => ({ key, value })).find(e => e.key === "core.chatBubblesPan").value.default === game.settings.get("core", "chatBubblesPan")) {
            game.settings.set("core", "chatBubblesPan", game.user.flags?.world?.globalInterfaceVolume ?? game.settings.get(MODULE_SCOPE, "chatBubblesPan"));
        }
    }

    //CONFIG.statusEffects.push({ icon: 'modules/dhtr/icons/statuses/Blood_Puddle_A1_1x1.png', id: 'gore', label: 'gore' });
});

const MULTIPLIERS = [
    { label: '¼', value: 0.25 },
    { label: '½', value: 0.5 },
    { label: '×2', value: 2 },
    { label: '×4', value: 4 }
];

Hooks.on('renderChatMessageHTML', (message, html) => {
    const sys = message.system;
    if (!sys?.hasDamage && !sys?.hasHealing) return;
    if (!sys?.damage?.main) return;

    // Avoid duplicate injection on re-renders
    if (html.querySelector('.dh-damage-multipliers')) return;

    const isHealing = Boolean(sys.hasHealing && !sys.hasDamage);

    const container = document.createElement('div');
    container.className = 'dh-damage-multipliers';
    container.style.cssText = 'display:flex; gap:4px; margin-top:6px;';

    for (const { label, value } of MULTIPLIERS) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = label;
        btn.title = isHealing
            ? `Apply ${label} healing to targets/selected`
            : `Apply ${label} damage to targets/selected`;
        btn.style.cssText = 'flex:1; padding:2px 6px; font-size:0.85em;';

        btn.addEventListener('click', async event => {
            event.preventDefault();
            event.stopPropagation();

            const targets = getTargetActors();
            if (!targets.length) {
                ui.notifications.warn('Select or target at least one token first.');
                return;
            }

            const rollObj = parseDamageRoll(sys.damage.main);
            if (!rollObj || typeof rollObj.total !== 'number') {
                console.warn('Could not parse system.damage.main:', sys.damage.main);
                return;
            }

            const scaledTotal = Math.max(0, Math.floor(rollObj.total * value));
            const damageTypes = rollObj.options?.damageTypes ?? [];

            for (const actor of targets) {
                if (isHealing && typeof actor.takeHealing === 'function') {
                    await actor.takeHealing(scaledTotal);
                } else if (typeof actor.takeDamage === 'function') {
                    // Pass the scaled total and original damage types/options
                    await actor.takeDamage(
                        {
                            ...rollObj,
                            total: scaledTotal,
                            options: {
                                ...rollObj.options,
                                damageTypes
                            }
                        },
                        sys.source ?? {}
                    );
                } else {
                    ui.notifications.warn(`Actor "${actor.name}" does not support direct damage/healing.`);
                }
            }

            ui.notifications.info(
                `Applied ${scaledTotal} (${label} of ${rollObj.total}) ${isHealing ? 'healing' : 'damage'} to ${targets.length} target(s).`
            );
        });

        container.appendChild(btn);
    }

    const existingApplyBtn = html.querySelector('[data-action="applyDamage"], .apply-damage, footer');
    if (existingApplyBtn?.parentElement) {
        existingApplyBtn.parentElement.insertBefore(container, existingApplyBtn.nextSibling);
    } else {
        html.querySelector('.message-content')?.appendChild(container);
    }
});

function parseDamageRoll(mainField) {
    if (typeof mainField === 'string') {
        try {
            return JSON.parse(mainField);
        } catch (err) {
            console.error('Failed to parse DamageRoll JSON:', err);
            return null;
        }
    }
    return mainField && typeof mainField === 'object' ? foundry.utils.deepClone(mainField) : null;
}

function getTargetActors() {
    const targeted = Array.from(game.user.targets)
        .map(t => t.actor)
        .filter(Boolean);
    if (targeted.length) return targeted;

    return canvas.tokens.controlled
        .map(t => t.actor)
        .filter(Boolean);
}


console.log(`Tablerules has been loaded (${performance.now() - start_time}ms).`);
