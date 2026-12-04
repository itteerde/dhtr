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
    ],

    // --- NEW VAMP & RALLY SUB-CATEGORIES ---
    "Vamp & Rally — Stalling for Time": [
        "Hold the line, lads! Keep their eyes on your steel while I work out which way the wind’s blowing—and where we left the powder.",
        "Make some noise, you sea-dogs! Look terrifying, wave your cutlasses, and pretend this was the plan all along!",
        "Nobody dies until I finish counting the exits! Give me two minutes of theater and three of sheer stubbornness!",
        "Dance with ’em, boys! Keep ’em busy—genius takes a moment to percolate, and I am currently brewing a miracle!",
        "Stretch it out, crew! Every second they spend shouting at us is a second they aren't looking behind them!"
    ],
    "Vamp & Rally — Greed & Plunder": [
        "Look at the gilt on that stern, lads! That’s six months of rum, silk, and bad decisions floating right in front of us!",
        "Their hold is riding low, their bellies are full, and their hands are soft! Go relieve them of the heavy lifting!",
        "Do you want to die poor in a ditch, or retire rich enough to buy the magistrate who tried to hang you? Haul away!",
        "Every splinter between you and that galleon is paid for in Spanish silver! Break through and collect your wages!",
        "I smell bullion, fine brandy, and a captain who doesn’t know how to use his cannons! Who wants first pick of the chest?!"
    ],
    "Vamp & Rally — Defiance & Sheer Spite": [
        "They brought three ships because one wasn't brave enough! Let’s show them what a proper mistake looks like!",
        "The gallows have been waiting ten years for us, lads—I say we keep the hangman waiting a little longer!",
        "We’re outnumbered, outgunned, and downwind. Frankly, it’s the only way to keep things interesting! To the guns!",
        "If the sea wants us, she’ll have to pry us off this deck with a crowbar! Show ’em your teeth!",
        "They think we’re cornered! Good! Now we don't have to waste time aiming—fire in every direction!"
    ],
    "Vamp & Rally — Glory & Infamy": [
        "Sing loud enough to wake the drowned, boys! By sundown, every port from here to Tortuga will know who took this prize!",
        "Today we write a verse they’ll be too scared to sing in church! Make it a loud one!",
        "Remember this wind, lads! When they tell stories about the madmen who sailed into hell and came out with the devil’s purse, they’re talking about us!",
        "Stand tall on those ratlines! If we’re going to ruin the Navy’s afternoon, let’s have the decency to look magnificent doing it!"
    ],
    "Vamp & Rally — Dirty Work & Panic Control": [
        "Stop gawking at the fire and grab a bucket! You can panic on your own time once we’re afloat!",
        "Heave, you bilge-rats! Put your backs into it before I personally introduce your ribs to a belaying pin!",
        "It’s just a little water, a lot of smoke, and several men trying to kill us—nothing you haven't survived before breakfast! Move!",
        "Patch that hull or learn to breathe through your ears! Double time on the pumps, now!"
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
<div style="display:flex;flex-direction:column;gap:8px;min-width:420px;">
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