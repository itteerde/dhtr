const actor = canvas.tokens.controlled[0]?.actor || game.user.character;

if (!actor) {
    ui.notifications.warn("Select a token or assign a character to your user first.");
    return;
}

const imgSrc = canvas.tokens.controlled[0]?.document.texture.src || actor.img;

const content = `
  <div class="form-group" style="flex-direction: column; align-items: stretch; gap: 10px;">
    <div>
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 5px;">
        <label for="character-speech" style="font-weight: bold;">What does ${actor.name} say?</label>
        <div style="display: inline-flex; border: 1px solid var(--color-border-light-tertiary, #7a7971); border-radius: 4px; overflow: hidden; font-size: 0.85em;">
          <label style="padding: 2px 8px; cursor: pointer; display: flex; align-items: center; gap: 4px; margin: 0;">
            <input type="radio" name="inputMode" value="text" checked style="margin: 0;" />
            <span>Text</span>
          </label>
          <label style="padding: 2px 8px; cursor: pointer; display: flex; align-items: center; gap: 4px; margin: 0; border-left: 1px solid var(--color-border-light-tertiary, #7a7971);">
            <input type="radio" name="inputMode" value="html" style="margin: 0;" />
            <span>HTML</span>
          </label>
        </div>
      </div>
      <textarea id="character-speech" name="speech" rows="5" style="width: 100%; resize: vertical;" autofocus></textarea>
    </div>
    <label style="display: flex; align-items: center; gap: 6px; cursor: pointer; user-select: none;">
      <input type="checkbox" name="includePortrait" />
      <span>Include character portrait</span>
    </label>
  </div>
`;

foundry.applications.api.DialogV2.prompt({
    window: {
        title: `Speak as ${actor.name}`,
        icon: "fas fa-comment-dots"
    },
    content,
    render: (event, dialog) => {
        const textarea = dialog.element.querySelector("#character-speech");
        for (const radio of dialog.element.querySelectorAll('input[name="inputMode"]')) {
            radio.addEventListener("change", (e) => {
                const isHtml = e.target.value === "html";
                textarea.style.fontFamily = isHtml ? "var(--font-monospace, monospace)" : "inherit";
                textarea.placeholder = isHtml ? "Enter HTML markup..." : "";
            });
        }
    },
    ok: {
        label: "Send",
        icon: "fas fa-paper-plane",
        callback: async (event, button) => {
            const form = button.form;
            const rawInput = form.elements.speech.value.trim();
            if (!rawInput) return;

            const isHtml = form.querySelector('input[name="inputMode"]:checked')?.value === "html";
            const includePortrait = form.elements.includePortrait.checked;

            const formattedBody = isHtml
                ? rawInput
                : foundry.utils.escapeHTML(rawInput).replace(/\n/g, "<br>");

            const portraitHtml = includePortrait
                ? `<img src="${imgSrc}" alt="${actor.name}" style="width: 100%; height: auto; border-radius: 4px; margin-bottom: 8px; display: block; object-fit: cover;" />`
                : "";

            const messageContent = `
        <div class="character-speech-card">
          ${portraitHtml}
          <div style="font-size: 1.05em; line-height: 1.4;">${formattedBody}</div>
        </div>
      `;

            await ChatMessage.create({
                speaker: ChatMessage.getSpeaker({ actor }),
                content: messageContent,
                style: CONST.CHAT_MESSAGE_STYLES.IC
            });
        }
    }
});