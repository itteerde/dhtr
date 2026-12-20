const PRESETS = {
    "Ship's Log": {
        header: "CAPTAIN'S LOG — DAY 42",
        sub: "Lat. 14°N, Lon. 61°W • Wind: NNE, Fresh Gale",
        body: "Sighted a brigantine flying no colors off the starboard bow at dawn. Kept the guns run in and our storm canvas trimmed low—she passed within two cables without spotting our wake. Crew morale remains steady, though the salt pork is turning.",
        sign: "— Capt. Vane, HMS Revenant",
        ink: "#3a1e0c",
        seal: "⚓"
    },
    "Wanted Poster": {
        header: "WANTED — DEAD OR ALIVE",
        sub: "BY ORDER OF THE CROWN ADMIRALTY",
        body: "FIVE HUNDRED GOLD SOVEREIGNS reward for the capture of the notorious privateer known as 'BLACK-FIN', wanted for piracy on the high seas, smuggling contraband rum, and theft of a royal sloop.",
        sign: "Issued at Port Royal • Do Not Approach Unarmed",
        ink: "#5e1111",
        seal: "☠"
    },
    "Torn Letter": {
        header: "My Dearest Accomplice,",
        sub: "Recovered from a waxed oilskin pouch",
        body: "If you are reading this, the magistrate found the ledger before I could burn it. Take the dinghy at low tide and meet our contact beneath the broken pier. Bring the compass—and trust no one wearing brass buttons.",
        sign: "Yours in haste, A.",
        ink: "#2b1d14",
        seal: "✒"
    },
    "Harbor Notice": {
        header: "NOTICE TO ALL MARINERS",
        sub: "HARBORMASTER'S OFFICE",
        body: "Due to unnatural fog banks and three missing merchantmen off Shoal Point, all vessels departing after sundown do so at their own peril. No salvage claims will be honored by the port authority.",
        sign: "Signed, Harbormaster Vance",
        ink: "#1c2833",
        seal: "🧭"
    }
};

const token = canvas.tokens.controlled[0];
const actor = token?.actor ?? game.user.character;

const opts = Object.keys(PRESETS).map(k => `<option value="${k}">${k}</option>`).join("");
const init = PRESETS["Ship's Log"];

const content = `
<div style="display:flex;flex-direction:column;gap:8px;min-width:420px;">
  <div style="display:flex;gap:8px;align-items:center;">
    <label for="h-type" style="white-space:nowrap;"><strong>Document Style:</strong></label>
    <select id="h-type" style="flex:1;">${opts}</select>
  </div>
  <input id="h-head" type="text" value="${init.header}" placeholder="Title / Heading" style="width:100%;" />
  <input id="h-sub" type="text" value="${init.sub}" placeholder="Date / Subtitle / Location" style="width:100%;" />
  <textarea id="h-body" rows="5" placeholder="Write your message..." style="width:100%;resize:vertical;">${init.body}</textarea>
  <input id="h-sign" type="text" value="${init.sign}" placeholder="Signature / Seal text" style="width:100%;" />
</div>`;

await foundry.applications.api.DialogV2.wait({
    window: { title: "Parchment & Log Publisher", icon: "fa-solid fa-scroll" },
    content,
    render: (ev, dlg) => {
        const el = dlg.element;
        el.querySelector("#h-type").addEventListener("change", e => {
            const p = PRESETS[e.target.value];
            if (!p) return;
            el.querySelector("#h-head").value = p.header;
            el.querySelector("#h-sub").value = p.sub;
            el.querySelector("#h-body").value = p.body;
            el.querySelector("#h-sign").value = p.sign;
        });
    },
    buttons: [
        {
            action: "post", label: "Post to Chat", icon: "fa-solid fa-feather-pointed", default: true,
            callback: async (ev, btn, dlg) => {
                const el = dlg.element;
                const p = PRESETS[el.querySelector("#h-type").value] ?? PRESETS["Ship's Log"];
                const head = el.querySelector("#h-head").value.trim();
                const sub = el.querySelector("#h-sub").value.trim();
                const rawBody = el.querySelector("#h-body").value.trim();
                const sign = el.querySelector("#h-sign").value.trim();
                if (!head && !rawBody) return;

                // Create an illuminated drop-cap on the first letter
                const firstChar = rawBody.charAt(0);
                const restBody = rawBody.slice(1).replace(/\n/g, "<br>");
                const formattedBody = rawBody
                    ? `<span style="float:left;font-size:2.3em;line-height:0.82;padding:2px 6px 0 0;font-weight:bold;color:${p.ink};">${firstChar}</span>${restBody}`
                    : "";

                const cardHtml = `
        <div style="
          position:relative;
          background:
            radial-gradient(ellipse at 20% 15%, rgba(255,248,225,0.55) 0%, transparent 55%),
            radial-gradient(ellipse at 85% 85%, rgba(139,90,43,0.28) 0%, transparent 60%),
            repeating-linear-gradient(0deg, rgba(112,72,32,0.04) 0px, rgba(112,72,32,0.04) 1px, transparent 1px, transparent 4px),
            linear-gradient(160deg, #efe0b9 0%, #dfc48c 55%, #cbb07a 100%);
          color:${p.ink};
          border:1px solid #8c6239;
          border-radius:3px 10px 4px 8px / 8px 4px 9px 3px;
          padding:14px 16px 16px 16px;
          box-shadow:
            inset 0 0 24px rgba(82,45,16,0.42),
            inset 0 0 4px rgba(45,22,6,0.6),
            2px 3px 6px rgba(0,0,0,0.45);
          font-family:'Palatino Linotype','Book Antiqua',Palatino,Georgia,serif;
          text-shadow:0 1px 0 rgba(255,250,235,0.45);
        ">
          <div style="border:1px double rgba(92,51,23,0.45);padding:10px 12px;border-radius:2px;">
            ${head ? `<div style="font-size:1.18em;font-weight:bold;letter-spacing:0.8px;text-transform:uppercase;text-align:center;color:${p.ink};border-bottom:1px solid rgba(92,51,23,0.5);padding-bottom:4px;margin-bottom:4px;">${head}</div>` : ""}
            ${sub ? `<div style="font-size:0.78em;font-style:italic;text-align:center;opacity:0.82;margin-bottom:10px;">${sub}</div>` : ""}
            <div style="font-size:0.95em;line-height:1.48;text-align:justify;">${formattedBody}</div>
            <div style="display:flex;align-items:center;justify-content:space-between;margin-top:12px;padding-top:6px;border-top:1px dashed rgba(92,51,23,0.35);">
              <div style="width:28px;height:28px;border-radius:50%;background:radial-gradient(circle at 35% 35%, #b82929, #6e1111);color:#f5d6c6;display:flex;align-items:center;justify-content:center;font-size:0.95em;box-shadow:1px 2px 3px rgba(0,0,0,0.45),inset 0 0 4px rgba(0,0,0,0.5);border:1px solid #4a0a0a;">${p.seal}</div>
              <div style="font-style:italic;font-weight:bold;font-size:0.88em;color:${p.ink};text-align:right;flex:1;padding-left:8px;">${sign}</div>
            </div>
          </div>
        </div>`;

                const speaker = token ? ChatMessage.getSpeaker({ token: token.document }) : actor ? ChatMessage.getSpeaker({ actor }) : ChatMessage.getSpeaker();
                await ChatMessage.create({ speaker, content: cardHtml });
            }
        },
        { action: "cancel", label: "Discard", icon: "fa-solid fa-xmark" }
    ],
    rejectClose: false
});