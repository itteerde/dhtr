const users = game.users.filter(u => u.id !== game.user.id);
const token = canvas.tokens.controlled[0];
const actor = token?.actor ?? game.user.character;

const userBoxes = users.map(u => `
  <label style="display:inline-flex;align-items:center;gap:4px;padding:3px 7px;border:1px solid rgba(255,255,255,0.2);border-radius:4px;cursor:pointer;font-size:0.88em;background:rgba(0,0,0,0.18);">
    <input type="checkbox" class="w-user" value="${u.id}" data-gm="${u.isGM}" ${u.isGM ? "checked" : ""} />
    <span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${u.color};"></span>
    <span>${u.name}${u.isGM ? " (GM)" : ""}</span>
  </label>
`).join("");

const content = `
<div style="display:flex;flex-direction:column;gap:9px;min-width:470px;">
  <div style="display:flex;flex-direction:column;gap:4px;">
    <div style="display:flex;justify-content:space-between;align-items:center;">
      <strong>Recipients:</strong>
      <div style="display:flex;gap:4px;font-size:0.82em;">
        <button type="button" data-pick="gm" style="padding:1px 6px;cursor:pointer;">GM Only</button>
        <button type="button" data-pick="all" style="padding:1px 6px;cursor:pointer;">All</button>
        <button type="button" data-pick="none" style="padding:1px 6px;cursor:pointer;">Clear</button>
      </div>
    </div>
    <div style="display:flex;flex-wrap:wrap;gap:5px;">
      ${userBoxes || "<em>No other users exist in this world.</em>"}
    </div>
  </div>

  <div style="display:flex;flex-direction:column;gap:4px;">
    <div style="display:flex;justify-content:space-between;align-items:center;">
      <label for="w-msg"><strong>Message (Drag &amp; drop items/journals/actors here):</strong></label>
      <div style="display:flex;gap:3px;">
        <button type="button" data-fmt="b" title="Bold" style="padding:1px 6px;font-weight:bold;cursor:pointer;">B</button>
        <button type="button" data-fmt="i" title="Italic" style="padding:1px 6px;font-style:italic;cursor:pointer;">I</button>
        <button type="button" data-fmt="q" title="Quote" style="padding:1px 6px;cursor:pointer;">❝</button>
      </div>
    </div>
    <textarea id="w-msg" rows="5" placeholder="Write a secret message, or drop any Item, Actor, Journal Page, or RollTable here to insert a clickable link..." style="width:100%;resize:vertical;font-family:inherit;"></textarea>
  </div>

  <div style="display:flex;flex-direction:column;gap:4px;">
    <label><strong>Live Enriched Preview:</strong></label>
    <div id="w-prev" style="min-height:68px;max-height:180px;overflow-y:auto;border:1px dashed rgba(255,255,255,0.28);border-radius:4px;padding:8px 10px;background:rgba(0,0,0,0.15);">
      <span style="opacity:0.55;font-style:italic;font-size:0.9em;">Type or drop a document above to preview...</span>
    </div>
  </div>
</div>`;

const TextEditorImpl = foundry.applications?.ux?.TextEditor?.implementation ?? TextEditor;

await foundry.applications.api.DialogV2.wait({
    window: { title: "Compose Rich Whisper", icon: "fa-solid fa-user-secret" },
    content,
    render: (ev, dlg) => {
        const el = dlg.element;
        const msgEl = el.querySelector("#w-msg");
        const prevEl = el.querySelector("#w-prev");
        const boxes = el.querySelectorAll(".w-user");

        let timer = null;
        const updatePreview = () => {
            clearTimeout(timer);
            timer = setTimeout(async () => {
                const raw = msgEl.value.trim();
                if (!raw) {
                    prevEl.innerHTML = `<span style="opacity:0.55;font-style:italic;font-size:0.9em;">Type or drop a document above to preview...</span>`;
                    return;
                }
                const html = raw.replace(/\n/g, "<br>");
                prevEl.innerHTML = await TextEditorImpl.enrichHTML(html, { async: true });
            }, 120);
        };

        // Quick recipient buttons
        el.querySelectorAll("[data-pick]").forEach(b => {
            b.addEventListener("click", () => {
                const mode = b.dataset.pick;
                boxes.forEach(cb => {
                    cb.checked = mode === "all" ? true : mode === "gm" ? cb.dataset.gm === "true" : false;
                });
            });
        });

        // Formatting toolbar buttons
        el.querySelectorAll("[data-fmt]").forEach(b => {
            b.addEventListener("click", () => {
                const start = msgEl.selectionStart;
                const end = msgEl.selectionEnd;
                const sel = msgEl.value.slice(start, end) || "text";
                const tag = b.dataset.fmt === "b" ? `<b>${sel}</b>` : b.dataset.fmt === "i" ? `<i>${sel}</i>` : `<blockquote>${sel}</blockquote>`;
                msgEl.setRangeText(tag, start, end, "select");
                msgEl.focus();
                updatePreview();
            });
        });

        // Native Foundry Drag & Drop (@UUID link insertion)
        msgEl.addEventListener("dragover", e => e.preventDefault());
        msgEl.addEventListener("drop", async e => {
            e.preventDefault();
            let data;
            try {
                data = JSON.parse(e.dataTransfer.getData("text/plain"));
            } catch { return; }
            if (!data?.uuid) return;

            const doc = await fromUuid(data.uuid);
            const label = doc?.name ?? data.uuid;
            const link = `@UUID[${data.uuid}]{${label}}`;
            const pos = msgEl.selectionStart ?? msgEl.value.length;
            msgEl.setRangeText(link, pos, pos, "end");
            msgEl.focus();
            updatePreview();
        });

        msgEl.addEventListener("input", updatePreview);
    },
    buttons: [
        {
            action: "whisper",
            label: "Send Whisper",
            icon: "fa-solid fa-paper-plane",
            default: true,
            callback: async (ev, btn, dlg) => {
                const el = dlg.element;
                const raw = el.querySelector("#w-msg").value.trim();
                const recipients = [...el.querySelectorAll(".w-user:checked")].map(cb => cb.value);

                if (!recipients.length) {
                    ui.notifications.warn("Select at least one recipient for the whisper.");
                    return;
                }
                if (!raw) return;

                const speaker = token
                    ? ChatMessage.getSpeaker({ token: token.document })
                    : actor
                        ? ChatMessage.getSpeaker({ actor })
                        : ChatMessage.getSpeaker();

                await ChatMessage.create({
                    speaker,
                    content: raw.replace(/\n/g, "<br>"),
                    whisper: recipients
                });
            }
        }
    ],
    rejectClose: false
});