(() => {
  "use strict";

  const panel = document.getElementById("share-panel");
  const message = document.getElementById("share-message");
  const match = /^#access=([A-Za-z0-9_-]{43})$/.exec(location.hash);
  window.addEventListener("hashchange", () => location.reload());
  if (!match) return;

  async function openQuiz() {
    message.textContent = "Opening the practice exam…";
    const rawKey = Uint8Array.from(atob(match[1].replace(/-/g, "+").replace(/_/g, "/")), char => char.charCodeAt(0));
    const key = await crypto.subtle.importKey("raw", rawKey, "AES-GCM", false, ["decrypt"]);
    const response = await fetch("./question-bank.bin", {referrerPolicy: "no-referrer"});
    if (!response.ok) throw new Error("The question bank could not be loaded.");

    const payload = new Uint8Array(await response.arrayBuffer());
    const ivLength = 12;
    const plaintext = await crypto.subtle.decrypt(
      {name: "AES-GCM", iv: payload.subarray(0, ivLength)},
      key,
      payload.subarray(ivLength)
    );
    window.AIP_QUESTIONS = JSON.parse(new TextDecoder("utf-8", {fatal: true}).decode(plaintext));

    const app = document.createElement("script");
    app.src = "./quiz.js";
    app.addEventListener("load", () => { panel.hidden = true; }, {once: true});
    app.addEventListener("error", () => {
      delete window.AIP_QUESTIONS;
      message.textContent = "The quiz could not load. Try opening your invitation again.";
    }, {once: true});
    document.head.append(app);
  }

  openQuiz().catch(() => {
    message.textContent = "This invitation could not open the quiz. Check that you copied the complete link.";
  });
})();
