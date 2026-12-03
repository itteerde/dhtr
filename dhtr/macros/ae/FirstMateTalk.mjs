const PUNCHLINES = {
    "Blade & Boarding": [
        "Careful with that iron, darling—I’d hate to ruin a good shirt before I rob it off your back.",
        "You fight like a man who’s never had to swim in wool, and frankly, it’s insulting to the ocean.",
        "I have a blade for your ribs, a pistol for your pride, and a schedule I am already behind on.",
        "Keep swinging. Eventually you’re bound to hit something, even if it’s just your own dignity.",
        "Send him to the crabs! At least they won't complain about the company.",
        "You’re bleeding on my deck. Either die neatly or step over the rail."
    ],
    "Rum, Ruin & Wit": [
        "The problem is not the ambush. The problem is your attitude about the ambush. Also, we are out of powder.",
        "I am a person of my word! It’s just terribly misunderstood by people with gallows.",
        "Why is the leverage always gone? One minute you have a hostage, the next you’re negotiating with a pelican.",
        "Technically, it’s only mutiny if the captain survives long enough to file the paperwork.",
        "Destiny is a fickle mistress, love, and she’s currently drinking my rum.",
        "We are not lost. We are exploring an uncharted sequence of catastrophic mistakes."
    ],
    "Sharp Tongues & Betrayal": [
        "Do not look at me like a wounded puppy—you knew I was a snake when you invited me aboard.",
        "If I wanted honesty, I’d have married a priest. I wanted a ship, so I came to you.",
        "You are a liar, a thief, and entirely without redemption. Naturally, I find you exhausting.",
        "Keep your charm in your scabbard, querido—it’s duller than your cutlass.",
        "I saved your life twice this week. Do not make me correct the error.",
        "Trust is a luxury for people who don't carry concealed daggers."
    ],
    "Parley & Extortion": [
        "Consider this a tax on poor navigation. Pay in gold, and we won’t collect in teeth.",
        "We can do this the civilized way with ink and silver, or the entertaining way with grapples and fire.",
        "I’m not robbing you, Governor. I’m redistributing stagnant royal assets into a dynamic maritime economy.",
        "Name your price, then cut it in half so we skip the part where I laugh at you.",
        "A gentleman settles his debts. A pirate settles his accounts. Guess who is holding the match?"
    ],
    "Grit, Salt & Superstition": [
        "Red sky at morning, black flags by noon. Tighten the rigging and pray your boots don't fill.",
        "The sea doesn't care about your titles or prayers—she takes everyone at the same depth.",
        "Dead men tell no tales, aye, but drowned men leave terrible debts.",
        "Never whistle on a lee shore, never trust a calm in October, and never turn your back on two pistols.",
        "Three leagues of shoals to port, a squall to stern, and half a barrel of salt pork. Stop whining and haul.",
        "No prey, no pay. If you wanted a pension, you should’ve joined the King’s navy."
    ],
    "Taverns & Toasts": [
        "To the ships that didn't sink, the women who didn't shoot us, and the magistrates who haven't caught us!",
        "Drink up, lads—tomorrow we either dine in luxury or swing in the breeze, and I refuse to do either sober.",
        "I once traded a cursed compass for a monkey, a monkey for a sloop, and the sloop for this drink.",
        "Pour another round before the barkeep realizes none of these coins are stamped by a real kingdom."
    ]
};

const token = canvas.tokens.controlled[0];
const actor = token?.actor ?? game.user.character;
const speakerName = token?.name ?? actor?.name ?? game.user.name;

let opts = "", first = "";
for (const [cat, lines] of Object.entries(PUNCHLINES)) {
    opts += `<optgroup label="${cat}">`;
    for (const l of lines) {
        if (!first) first = l;
        opts += `<option value="${l.replace(/"/g, "&quot;")}">${l}</option>`;
    }
    opts += `</optgroup>`;
}

const content = `
<div style="display:flex;flex-direction:column;gap:8px;min-width:400px;">
  <div><strong>Speaking as:</strong> <span style="color:var(--color-text-hyperlink);">${speakerName}</span></div>
  <select id="p-sel" style="width:100%;">${opts}</select>
  <textarea id="p-txt" rows="4" style="width:100%;resize:vertical;">${first}</textarea>
</div>`;

await foundry.applications.api.DialogV2.wait({
    window: { title: "Pirate's Silver Tongue", icon: "fa-solid fa-skull-crossbones" },
    content,
    render: (ev, dlg) => {
        const el = dlg.element;
        el.querySelector("#p-sel").addEventListener("change", e => el.querySelector("#p-txt").value = e.target.value);
    },
    buttons: [
        {
            action: "talk", label: "Talk", icon: "fa-solid fa-comment-dots", default: true,
            callback: async (ev, btn, dlg) => {
                const text = dlg.element.querySelector("#p-txt").value.trim();
                if (!text) return;
                const speaker = token ? ChatMessage.getSpeaker({ token: token.document }) : actor ? ChatMessage.getSpeaker({ actor }) : ChatMessage.getSpeaker();
                await ChatMessage.create({ speaker, content: text, style: CONST.CHAT_MESSAGE_STYLES.IC });
            }
        },
        { action: "cancel", label: "Hold Tongue", icon: "fa-solid fa-xmark" }
    ],
    rejectClose: false
});