const SHANTIES = {
    "Hauling & Capstan (Work Rhythms)": [
        "Heave away, bullies, heave with a will—the anchor is muddy and the tide won't stand still!",
        "One pull for the canvas, two pulls for the mast, and three for the harbour we're leaving at last!",
        "Round goes the capstan, clink goes the pawl, break out the hook or we'll never set sail at all!",
        "Put your back to the halyard, boys, haul her up high—there’s a gale in the belly of that grey northern sky."
    ],
    "Humming & Low Murmurs (Stealth & Watch)": [
        "hums a slow, salt-worn tune under their breath, tapping a steady beat against their knee.",
        "whistles a mournful harbour air, low enough that it barely carries past the rail.",
        "mutters the half-remembered chorus of an old smuggling ballad while checking the rigging.",
        "hums a jaunty jig entirely out of tune, seemingly unbothered by the tension."
    ],
    "Tavern Choruses & Drinking Airs": [
        "Raise your mugs to the breakers, lads, and down to the foam—for a sailor has forty ports and never a home!",
        "Oh, the tavern girl’s smiling and the barrel runs dry, so we'll sing till the magistrate marches on by!",
        "Here’s a health to the captain, and a curse on his maps, may we find all the treasure and none of the traps!",
        "Roll the rum down the table, boys, let the floorboards creak—we’ve a fortune to spend before Tuesday next week!"
    ],
    "Storms, Ghosts & Deep Water (Ominous)": [
        "Down in the green where the lantern-fish glide, lie the bones of the greedy who cheated the tide...",
        "When the bell on the reef rings with never a hand, keep your helm to the wind and stay clear of the land.",
        "Seven leagues down where the sunlight goes blind, all the promises made on the shore stay behind.",
        "Hear the wind in the shrouds like a widow’s lament—every coin from a wreck is a coin poorly spent."
    ],
    "Farewells & Homeward Bound": [
        "Farewell and adieu to you, ladies of the bay, for we've orders to weigh and we're sailing away!",
        "Clear the bar at the sunrise with a fair following breeze, and leave all our debts to the mercy of the seas.",
        "O’er the rim of the water where the morning stars fade, lies the port where our fortunes and follies were made."
    ]
};

const token = canvas.tokens.controlled[0];
const actor = token?.actor ?? game.user.character;
const speakerName = token?.name ?? actor?.name ?? game.user.name;

let opts = "", first = "";
for (const [cat, lines] of Object.entries(SHANTIES)) {
    opts += `<optgroup label="${cat}">`;
    for (const l of lines) {
        if (!first) first = l;
        opts += `<option value="${l.replace(/"/g, "&quot;")}">${l}</option>`;
    }
    opts += `</optgroup>`;
}

const content = `
<div style="display:flex;flex-direction:column;gap:8px;min-width:400px;">
  <div><strong>Performer:</strong> <span style="color:var(--color-text-hyperlink);">${speakerName}</span></div>
  <select id="s-sel" style="width:100%;">${opts}</select>
  <textarea id="s-txt" rows="3" style="width:100%;resize:vertical;">${first}</textarea>
</div>`;

await foundry.applications.api.DialogV2.wait({
    window: { title: "Sea Shanties & Melodies", icon: "fa-solid fa-music" },
    content,
    render: (ev, dlg) => {
        const el = dlg.element;
        el.querySelector("#s-sel").addEventListener("change", e => el.querySelector("#s-txt").value = e.target.value);
    },
    buttons: [
        {
            action: "sing", label: "Sing", icon: "fa-solid fa-music", default: true,
            callback: async (ev, btn, dlg) => {
                const text = dlg.element.querySelector("#s-txt").value.trim();
                if (!text) return;
                const speaker = token ? ChatMessage.getSpeaker({ token: token.document }) : actor ? ChatMessage.getSpeaker({ actor }) : ChatMessage.getSpeaker();
                await ChatMessage.create({
                    speaker,
                    content: `<div style="font-style:italic;border-left:3px solid var(--color-border-highlight,#ff6400);padding-left:8px;">♪ <em>"${text}"</em> ♫</div>`,
                    style: CONST.CHAT_MESSAGE_STYLES.IC
                });
            }
        },
        {
            action: "hum", label: "Hum / Emote", icon: "fa-solid fa-wind",
            callback: async (ev, btn, dlg) => {
                const text = dlg.element.querySelector("#s-txt").value.trim();
                if (!text) return;
                const speaker = token ? ChatMessage.getSpeaker({ token: token.document }) : actor ? ChatMessage.getSpeaker({ actor }) : ChatMessage.getSpeaker();
                await ChatMessage.create({
                    speaker,
                    content: `<div style="font-style:italic;opacity:0.9;">♪ ${text}</div>`,
                    style: CONST.CHAT_MESSAGE_STYLES.EMOTE
                });
            }
        },
        { action: "cancel", label: "Quiet", icon: "fa-solid fa-xmark" }
    ],
    rejectClose: false
});