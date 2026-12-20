const DEFAULT_PUNCHLINES = {
    // =========================================================================
    // PART I: HOMAGES & CAMPAIGN TONE (Treasure Island, Black Sails, PotC, etc.)
    // =========================================================================

    "Treasure Island — Dread, Black Spots & Old Sea Dogs": [
        { title: "Fifteen Men on a Dead Man’s Chest", content: "Fifteen men on a dead man’s chest, and half of ’em are still looking for the fellow who hid the key." },
        { title: "The Blind Man’s Stick", content: "Keep a weather eye on the dark, lads—when the blind man taps his stick, somebody’s already drawn the Black Spot." },
        { title: "The Lucky Ones", content: "Them that dies’ll be the lucky ones, mark my words, and the rest’ll wish they’d stayed ashore." },
        { title: "Rum and the Devil", content: "Rum and the devil have done for better men than us, yet here we are, still pouring." },
        { title: "One Leg and a Soft Voice", content: "Smile all you like, shipmate—a man with one leg and a soft voice is twice as dangerous as a captain with two." },
        { title: "The Map Isn’t Cursed", content: "The map isn’t cursed, boy. It’s the greedy bastards holding the corners of it." }
    ],

    "Black Sails — Grim Pragmatism & Monsters": [
        { title: "Monsters We Brought Aboard", content: "In the dark, there is no discovery. There is only the monsters we brought aboard with us." },
        { title: "Built the Gallows", content: "Civilization is just a polite word for the men who built the gallows before they stole the land." },
        { title: "Might as Well Be Magnificent", content: "Everyone is a monster to someone, sweetheart. Since we are so far beyond it, we might as well be magnificent." },
        { title: "Pact Between Desperate Men", content: "This isn’t a democracy of saints—it’s a pact between desperate men who’d rather hang together than starve apart." },
        { title: "Who Still Has the Guns", content: "History won’t remember who was right. It will only remember who still has the guns when the smoke clears." },
        { title: "Reputation Is Ammunition", content: "A reputation isn’t vanity, lads—it’s ammunition you don’t have to pay powder for." }
    ],

    "Pirates of the Caribbean — Chaotic Luck & Rum": [
        { title: "The Day You Almost Caught—", content: "You will always remember this as the day you almost caught—actually, never mind, cut the anchor cable!" },
        { title: "Why Is the Rum Always Gone?!", content: "Why is the rum always gone?! Worse—why is the rum gone right before the navy arrives?!" },
        { title: "Attitude About the Ambush", content: "The problem is not the ambush. The problem is your attitude about the ambush. Also, we are out of powder." },
        { title: "Trust a Dishonest Man", content: "I’m dishonest, and a dishonest man you can always trust to be dishonest. Honestly, it’s the honest ones you have to watch." },
        { title: "Madness or Brilliance", content: "This is either madness or brilliance—and it’s remarkable how often those two coincide on a Tuesday." },
        { title: "Parley!", content: "Parley! The ancient and sacred right of the deeply outnumbered!" }
    ],

    "Swashbuckler Classics — Duelists & Princess Bride Wit": [
        { title: "Saving My Left Hand", content: "I admit it, you are better than I am—which is why I’ve been saving my left hand for the chorus." },
        { title: "Prepare to Swim", content: "Hello. You boarded my ship, ruined my rigging, and spilled my wine. Prepare to swim." },
        { title: "Sign My Name Across Your Waistcoat", content: "Fencing is an art, darling, and I am about to sign my name across your waistcoat." },
        { title: "Have You Considered Surrender?", content: "You seem a decent fellow. I hate to throw you overboard. Have you considered surrender?" },
        { title: "Never Go In Against a Privateer", content: "Never go in against a privateer when death—or the prize chest—is on the line!" }
    ],

    "Daggerheart — Spotlight, Fear & Bold Gambits": [
        { title: "Take the Spotlight", content: "Take the spotlight, lads—let’s see what happens when we spend every ounce of hope we’ve got!" },
        { title: "Steel, Wind, and Terrible Judgment", content: "I don’t care how much Fear the horizon is holding—we’ve got steel, wind, and terrible judgment!" },
        { title: "Mark a Stress and Grin", content: "Mark a stress and grin, shipmates! Nobody writes songs about a safe harbor!" },
        { title: "Pistol Ball Through That Lantern", content: "Someone set me up—give me a distraction and I’ll put a pistol ball through that lantern!" },
        { title: "Captain’s Plan, Quartermaster’s Math", content: "If this goes sideways, remember: it was the Captain’s plan and the Quartermaster’s math!" }
    ],

    // =========================================================================
    // PART II: FIRST MATE’S DECK ORDERS (Golden Age Seamanship & Quarterdeck)
    // =========================================================================

    "First Mate — Weighing Anchor & Getting Under Way": [
        { title: "All Hands on Deck — Man the Capstan", content: "All hands on deck! Man the capstan, heave round, and break that anchor out of the mud!" },
        { title: "Cat and Fish the Anchor", content: "Up and away, you sea-dogs! Cat and fish the anchor, loose the topsails, and sheet home!" },
        { title: "Cast Off the Bowlines", content: "Cast off the bowlines! Hard a-port with the helm—let her pay off before we kiss the shoals!" },
        { title: "Crowd on Every Stitch of Canvas", content: "Crowd on every stitch of canvas she’ll carry! Royals, t’gallants, and studding sails—give her the wind!" },
        { title: "Like Ghosts on the Ebb Tide", content: "Quiet on the forecastle! Slip the cable and muffle the oars—we leave like ghosts on the ebb tide!" }
    ],

    "First Mate — Sailing, Tacking & Chasing": [
        { title: "Ready About! Helm’s A-Lee!", content: "Ready about! Helm’s a-lee! Stand by the jib sheets and brace the foreyards sharp!" },
        { title: "Mainsail Haul!", content: "Mainsail haul! Let go and haul—smartly now, before she loses way in the wind!" },
        { title: "Keep Her Full and By", content: "Keep her full and by, helmsman! Don’t let those sails shiver or I’ll have your hide for a topsail patch!" },
        { title: "Wet the Sails", content: "Wet the sails, boys! Swell the canvas and coax another knot out of her before sunset!" },
        { title: "Warship or Floating Barn?!", content: "Trim those braces! Look at the luff of that fore-topsail—are we sailing a warship or a floating barn?!" }
    ],

    "First Mate — Battle Stations & Boarding": [
        { title: "Beat to Quarters!", content: "Beat to quarters! Run out the guns, sand the decks, and wet the wads—no spark near the magazine!" },
        { title: "Whites of Their Eyes", content: "Hold your fire till you see the whites of their eyes and the splinters on their bulwarks!" },
        { title: "Boarders Away!", content: "Stand by the grappling irons! Boarders away—first man over the rail gets double share of the chest!" },
        { title: "Chain-Shot High, Grape Low", content: "Give ’em chain-shot high to strip their wings, then grape low to clear their decks!" },
        { title: "Marines to the Fighting Tops", content: "Marines to the fighting tops! Pick off their helmsman and anyone wearing too much gold lace!" }
    ],

    "First Mate — Squalls, Reefs & Damage Control": [
        { title: "All Hands Aloft to Reef Topsails", content: "All hands aloft to reef topsails! Lay out on the yards and tie those reef-points tight before the squall hits!" },
        { title: "Down Royals and T’gallants!", content: "Down royals and t’gallants! Strike the topmasts if she heels another inch—move, you bilge-rats!" },
        { title: "Man the Chain Pumps!", content: "Man the chain pumps! Two watches, twenty-minute spells—pump or swim, lads, the sea doesn’t negotiate!" },
        { title: "Carpenters to the Lower Deck", content: "Carpenters to the lower deck with oakum, tallow, and shot-plugs! Stop that leak before the powder gets wet!" },
        { title: "Secure the Guns!", content: "Secure the guns—double-breech the lashings! A loose twelve-pounder in a heavy swell will sink us faster than the Navy!" }
    ],

    "First Mate — Crew Discipline, Articles & Prize Split": [
        { title: "Mind the Ship’s Articles!", content: "Mind the Ship’s Articles! No dicing by candlelight, no brawling between decks, and no stealing from the common chest!" },
        { title: "Belay That Muttering!", content: "Belay that muttering! Grievances wait till we drop anchor—on open water, one voice runs the deck!" },
        { title: "Grog Ration for the Fastest Watch", content: "Step lively, you salt-soaked layabouts! Grog ration goes to the watch that sets the fastest brace!" },
        { title: "Quartermaster’s Ledger Is Open", content: "Quartermaster’s ledger is open! Line up by the mainmast for your share—crippled limbs paid first, cowards paid nothing!" },
        { title: "Spanish Doubloon Nailed to the Mast", content: "Eyes aloft, mouths shut! The first man to spot a fat merchantman gets a Spanish doubloon nailed to the mast!" }
    ],

    "Improvisations": [
        {
            "title": "Aehm, ...[[cal.format MMMM DD YYYY]] Run y…",
            "content": "<figure><img src=\"https://static.dw.com/image/38937595_605.jpg\" alt=\"Your first Mate\"><figcaption>Aehm, ...</figcaption></figure><div style=\"text-align:center;width:100%;\"><p>[[cal.format MMMM DD YYYY]] Run you fools!</p></div>"
        },
        {
            "title": ". sdfsfdf",
            "content": "<iframe style=\"width: 100%; aspect-ratio: 16 / 9;\" src=\"https://www.youtube.com/embed/6qTghUgMOeY?list=PLR5APJwPaxYLjxW0xyiE8CZXOj0a2W9ms\" title=\"Two Steps From Hell - Impossible (feat. Merethe Soltvedt)\"></iframe>"
        },
        {
            "title": "Vintage Photo",
            "content": "<img src=\"https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQ_XDJygB9zOdZ9B592E3pELkek7rPFU8Mm87QmLn4Aig&amp;s=10\" alt=\"Vintage photo\" style=\"\n      display: block; max-width: 100%; filter: sepia(0.65) contrast(1.1) brightness(0.9) saturate(0.85); box-shadow: inset 0 0 30px rgba(60, 40, 15, 0.8)\">"
        },
        {
            "title": "Damaged Vintage Photo",
            "content": "<img src=\"https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQ_XDJygB9zOdZ9B592E3pELkek7rPFU8Mm87QmLn4Aig&amp;s=10\" alt=\"Organically worn vintage photo\" style=\"\n      display: block; max-width: 100%; filter: sepia(0.7) contrast(1.12) brightness(0.9) saturate(0.85); clip-path: polygon(\n        2% 2.5%, 5% 0.5%, 14% 0%, 16.5% 2.8%, 19% 2.5%, 22% 0.3%, 44% 0.5%, 45.5% 1.6%, 47% 0%, 63% 0.2%, 66% 1.4%, 72% 0%, 84% 0.4%, 87% 3%, 90% 2.8%, 92% 0.5%, 97.5% 2%,\n        99.5% 6%, 98.8% 24%, 97.2% 27%, 99.5% 31%, 99.2% 49%, 98.2% 50.5%, 99.6% 52%, 99.4% 74%, 96.8% 77%, 97.2% 81%, 99.5% 84%, 98.8% 95%, 97% 98%,\n        92% 99.6%, 81% 99%, 78.5% 97%, 75% 99.5%, 53% 99.2%, 51% 98%, 49.5% 99.6%, 29% 99%, 25% 96.8%, 21% 97.2%, 18% 99.6%, 7% 99%, 2.5% 97%,\n        0.5% 92%, 1% 79%, 2.8% 76%, 0.6% 72%, 0.4% 51%, 1.6% 49.5%, 0.5% 48%, 0.8% 28%, 2.5% 25%, 2.2% 21%, 0.5% 18%, 1% 5%\n      )\">"
        }
    ]
};

const macroDoc = this;
const FLAG_SCOPE = "world";
const FLAG_KEY = "pirateSilverTongue";

const escapeAttr = str => String(str ?? "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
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
const deriveTitle = (html, fallback = "Untitled Entry") => {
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

// Normalize legacy string entries into { title, content } objects
const normalizeData = raw => {
    const out = {};
    let migrated = false;
    for (const [cat, items] of Object.entries(raw ?? {})) {
        if (!Array.isArray(items)) continue;
        out[cat] = items.map(entry => {
            if (typeof entry === "string") {
                migrated = true;
                return { title: deriveTitle(entry), content: entry };
            }
            const content = entry?.content ?? "";
            const title = (entry?.title ?? "").trim() || deriveTitle(content);
            return { title, content };
        });
    }
    return { data: out, migrated };
};

// Load per-player punchlines; seed/migrate if needed
let rawSaved = foundry.utils.deepClone(game.user.getFlag(FLAG_SCOPE, FLAG_KEY));
if (!rawSaved) {
    const legacyMacroData = macroDoc?.getFlag(FLAG_SCOPE, "punchlines");
    rawSaved = foundry.utils.deepClone(legacyMacroData ?? DEFAULT_PUNCHLINES);
    const { data } = normalizeData(rawSaved);
    await game.user.setFlag(FLAG_SCOPE, FLAG_KEY, data);
    rawSaved = data;
} else {
    const { data, migrated } = normalizeData(rawSaved);
    if (migrated) await game.user.setFlag(FLAG_SCOPE, FLAG_KEY, data);
    rawSaved = data;
}
let punchlines = rawSaved;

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
const firstCat = Object.keys(punchlines)[0] ?? "General";
const firstEntry = punchlines[firstCat]?.[0] ?? { title: "", content: "" };
let selected = { cat: firstCat, idx: punchlines[firstCat]?.length ? 0 : -1 };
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
    editorBox: "min-height:0;width:100%;border:1px solid var(--color-border-light-tertiary);border-radius:4px;padding:6px;overflow-y:auto;word-break:break-word;display:flex;flex-direction:column;"
};

const content = `
<div id="pst-wrap" style="${S.wrap}">
  <div style="${S.left}">
    <div style="${S.filter}">
      <select id="pst-cat-filter" style="flex:1;min-width:0;"></select>
      <input id="pst-search" type="text" placeholder="Filter..." style="width:105px;flex:0 0 auto;" />
    </div>
    <div id="pst-list" style="${S.list}"></div>
  </div>

  <div style="${S.right}">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
      <div style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
        <strong>Speaking as:</strong> <span id="pst-speaker-name" style="color:var(--color-text-hyperlink);">${escapeAttr(initialSpeaker.name)}</span>
        <span style="opacity:0.65;font-size:11px;margin-left:6px;">(Saved to ${escapeAttr(game.user.name)})</span>
      </div>
      <button type="button" id="pst-reset-btn" style="flex:0 0 auto;width:auto;font-size:11px;padding:2px 8px;" title="Restore your personal list to defaults">
        <i class="fa-solid fa-rotate-left"></i> Reset Defaults
      </button>
    </div>

    <div style="${S.controls}">
      <label style="font-size:12px;width:62px;flex:0 0 auto;"><strong>Category:</strong></label>
      <select id="pst-cat-sel" style="flex:1;min-width:0;"></select>
      <input id="pst-cat-new" type="text" placeholder="New category name..." style="flex:1;min-width:0;display:none;" />
    </div>

    <div style="${S.controls}">
      <label for="pst-title-inp" style="font-size:12px;width:62px;flex:0 0 auto;"><strong>Title:</strong></label>
      <input id="pst-title-inp" type="text" placeholder="Short label shown in the list..." style="flex:1;min-width:0;" />
    </div>

    <div id="pst-editor-box" style="${S.editorBox}"></div>

    <div style="${S.controls}">
      <button type="button" id="pst-talk-btn" style="flex:1.2;font-weight:bold;"><i class="fa-solid fa-comment-dots"></i> Talk</button>
      <button type="button" id="pst-update-btn" style="flex:1;"><i class="fa-solid fa-pen-to-square"></i> Update</button>
      <button type="button" id="pst-add-btn" style="flex:1;"><i class="fa-solid fa-plus"></i> Save New</button>
      <button type="button" id="pst-del-btn" style="flex:0 0 auto;width:auto;padding:0 10px;" title="Delete selected"><i class="fa-solid fa-trash"></i></button>
    </div>
  </div>
</div>`;

let resizeObserver = null;
let controlTokenHookId = null;

await foundry.applications.api.DialogV2.wait({
    window: { title: "Pirate's Silver Tongue", icon: "fa-solid fa-skull-crossbones", resizable: true },
    position: { width: 920, height: 740 },
    content,
    buttons: [
        { action: "close", label: "Hold Tongue", icon: "fa-solid fa-xmark" }
    ],
    render: (ev, dlg) => {
        const el = dlg.element;
        const wrapEl = el.querySelector("#pst-wrap");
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

        const speakerNameEl = el.querySelector("#pst-speaker-name");
        const refreshSpeakerLabel = () => {
            if (speakerNameEl) speakerNameEl.textContent = getActiveSpeaker().name;
        };
        if (controlTokenHookId !== null) Hooks.off("controlToken", controlTokenHookId);
        controlTokenHookId = Hooks.on("controlToken", refreshSpeakerLabel);

        const listEl = el.querySelector("#pst-list");
        const filterSel = el.querySelector("#pst-cat-filter");
        const searchInp = el.querySelector("#pst-search");
        const catSel = el.querySelector("#pst-cat-sel");
        const catNew = el.querySelector("#pst-cat-new");
        const titleInp = el.querySelector("#pst-title-inp");
        const editorBox = el.querySelector("#pst-editor-box");
        const talkBtn = el.querySelector("#pst-talk-btn");
        const updateBtn = el.querySelector("#pst-update-btn");
        const addBtn = el.querySelector("#pst-add-btn");
        const delBtn = el.querySelector("#pst-del-btn");
        const resetBtn = el.querySelector("#pst-reset-btn");

        const setEditorHtml = (rawHtml) => {
            const html = toHtml(rawHtml);
            editorBox.innerHTML = "";
            const pm = document.createElement("prose-mirror");
            pm.id = "pst-editor";
            pm.setAttribute("name", "punchline");
            pm.setAttribute("toggled", "false");
            pm.setAttribute("compact", "true");
            pm.setAttribute("value", html);
            pm.value = html;
            pm.style.cssText = "flex:1;width:100%;min-height:140px;display:flex;flex-direction:column;white-space:pre-wrap;word-break:break-word;";
            editorBox.appendChild(pm);
        };

        const getEditorHtml = () => {
            const pm = editorBox.querySelector("#pst-editor");
            return pm?.value?.trim() ?? "";
        };

        const persist = async (msg) => {
            for (const [k, v] of Object.entries(punchlines)) {
                if (!v.length) delete punchlines[k];
            }
            await game.user.setFlag(FLAG_SCOPE, FLAG_KEY, punchlines);
            if (msg) ui.notifications.info(msg);
            return true;
        };

        const syncCategoryDropdowns = () => {
            const cats = Object.keys(punchlines);
            const prevFilter = filterSel.value || "__all__";
            filterSel.innerHTML = `<option value="__all__">All Categories</option>` +
                cats.map(c => `<option value="${escapeAttr(c)}">${escapeAttr(c)}</option>`).join("");
            filterSel.value = cats.includes(prevFilter) ? prevFilter : "__all__";

            catSel.innerHTML = cats.map(c => `<option value="${escapeAttr(c)}">${escapeAttr(c)}</option>`).join("") +
                `<option value="__new__">+ New Category...</option>`;
            if (selected.cat && cats.includes(selected.cat)) {
                catSel.value = selected.cat;
            }
        };

        const selectEntry = (cat, idx) => {
            selected = { cat, idx };
            const entry = punchlines[cat]?.[idx] ?? { title: "", content: "" };
            titleInp.value = entry.title ?? "";
            setEditorHtml(entry.content ?? "");
            if (cat && Object.keys(punchlines).includes(cat)) {
                catSel.value = cat;
                catNew.style.display = "none";
            }
            renderList();
        };

        const renderList = () => {
            const activeFilter = filterSel.value;
            const query = searchInp.value.trim().toLowerCase();
            listEl.innerHTML = "";

            for (const [cat, entries] of Object.entries(punchlines)) {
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
                    const [moved] = punchlines[dragState.cat].splice(dragState.idx, 1);
                    punchlines[cat].push(moved);
                    selected = { cat, idx: punchlines[cat].length - 1 };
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
                        <i class="fa-solid fa-grip-vertical" style="${S.grip}" title="Drag to reorder or move category"></i>
                        <span style="${S.text}" title="${escapeAttr(tooltip)}">${escapeAttr(title)}</span>
                        <i class="fa-solid fa-xmark" data-del="1" style="${S.delMini}" title="Delete entry"></i>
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
                        punchlines[cat].splice(idx, 1);
                        if (selected.cat === cat && selected.idx === idx) {
                            selected = { cat: "", idx: -1 };
                        }
                        await persist("Entry deleted.");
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

                        const [moved] = punchlines[dragState.cat].splice(dragState.idx, 1);
                        let targetIdx = idx;
                        if (dragState.cat === cat && dragState.idx < idx) targetIdx--;
                        if (insertAfter) targetIdx++;

                        punchlines[cat].splice(targetIdx, 0, moved);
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
                if (!punchlines[name]) punchlines[name] = [];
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
            if (!hasPayload(htmlVal)) return ui.notifications.warn("Nothing to say.");
            const { speaker } = getActiveSpeaker();
            await ChatMessage.create({
                speaker,
                content: htmlVal,
                style: CONST.CHAT_MESSAGE_STYLES.IC
            });
        });

        updateBtn.addEventListener("click", async () => {
            const htmlVal = getEditorHtml();
            if (!hasPayload(htmlVal)) return ui.notifications.warn("Content cannot be empty.");
            const targetCat = getTargetCategory();
            if (!targetCat) return ui.notifications.warn("Enter a category name.");

            const titleVal = titleInp.value.trim() || deriveTitle(htmlVal);
            titleInp.value = titleVal;
            const entry = { title: titleVal, content: htmlVal };

            if (selected.cat && selected.idx >= 0 && punchlines[selected.cat]?.[selected.idx] !== undefined) {
                if (selected.cat === targetCat) {
                    punchlines[targetCat][selected.idx] = entry;
                } else {
                    punchlines[selected.cat].splice(selected.idx, 1);
                    punchlines[targetCat].push(entry);
                    selected = { cat: targetCat, idx: punchlines[targetCat].length - 1 };
                }
            } else {
                punchlines[targetCat].push(entry);
                selected = { cat: targetCat, idx: punchlines[targetCat].length - 1 };
            }

            catNew.value = "";
            catNew.style.display = "none";
            if (await persist("Entry updated.")) {
                syncCategoryDropdowns();
                renderList();
            }
        });

        addBtn.addEventListener("click", async () => {
            const htmlVal = getEditorHtml();
            if (!hasPayload(htmlVal)) return ui.notifications.warn("Content cannot be empty.");
            const targetCat = getTargetCategory();
            if (!targetCat) return ui.notifications.warn("Enter a category name.");

            const titleVal = titleInp.value.trim() || deriveTitle(htmlVal);
            titleInp.value = titleVal;
            punchlines[targetCat].push({ title: titleVal, content: htmlVal });
            selected = { cat: targetCat, idx: punchlines[targetCat].length - 1 };
            catNew.value = "";
            catNew.style.display = "none";
            if (await persist(`Added "${titleVal}" to "${targetCat}".`)) {
                syncCategoryDropdowns();
                renderList();
            }
        });

        delBtn.addEventListener("click", async () => {
            if (!selected.cat || selected.idx < 0) return ui.notifications.warn("No entry selected.");
            punchlines[selected.cat].splice(selected.idx, 1);
            selected = { cat: "", idx: -1 };
            titleInp.value = "";
            setEditorHtml("");
            if (await persist("Selected entry deleted.")) {
                syncCategoryDropdowns();
                renderList();
            }
        });

        resetBtn.addEventListener("click", async () => {
            const ok = await foundry.applications.api.DialogV2.confirm({
                window: { title: "Reset Your Punchlines?" },
                content: `<p>Restore all default categories and entries for <strong>${escapeAttr(game.user.name)}</strong>? Your custom edits will be overwritten.</p>`
            });
            if (!ok) return;
            punchlines = foundry.utils.deepClone(DEFAULT_PUNCHLINES);
            const firstC = Object.keys(punchlines)[0];
            selected = { cat: firstC, idx: 0 };
            titleInp.value = punchlines[firstC][0].title;
            setEditorHtml(punchlines[firstC][0].content);
            if (await persist("Restored default punchlines.")) {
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