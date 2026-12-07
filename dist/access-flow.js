const start = document.querySelector("#class-start");
const verify = document.querySelector("#class-verify");
const status = document.querySelector("#access-status");
const startName = start.querySelector("[name=name]");
const code = verify.querySelector("[name=code]");
const step = document.querySelector("#class-stage");
const forms = [start.querySelector("form"), verify.querySelector("form")];
let working = false;

function changeStage(hasCode, message = "") {
  start.hidden = hasCode;
  verify.hidden = !hasCode;
  step.textContent = hasCode ? "Schritt 2 von 2" : "Schritt 1 von 2";
  if (hasCode) {
    verify.querySelector("[name=name]").value = startName.value.trim();
    code.value = "";
    code.removeAttribute("aria-invalid");
  }
  (hasCode ? code : startName).focus();
  status.textContent = message;
}
document.querySelector("#already-code").addEventListener("click", () => {
  if (!working && startName.reportValidity()) changeStage(true);
});
document.querySelector("#change-name").addEventListener("click", () => {
  if (!working) changeStage(false);
});
code.addEventListener("input", () => code.removeAttribute("aria-invalid"));

for (const form of forms) {
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (working) return;
    const body = new URLSearchParams(new FormData(form));
    const checking = form === forms[1];
    if (checking) {
      const pin = code.value.normalize("NFKC").replace(/[\s\u200B-\u200D\uFEFF-]/g, "");
      if (!/^\d{6}$/.test(pin)) {
        code.setAttribute("aria-invalid", "true");
        status.textContent = "Bitte gib den sechsstelligen Klassencode ein.";
        code.focus();
        return;
      }
      body.set("code", pin);
    }
    working = true;
    const submit = form.querySelector("[type=submit]");
    submit.disabled = true;
    status.textContent = checking ? "Code wird geprüft …" : "Anfrage wird gesendet …";
    try {
      const result = await fetch(form.action, {method:"POST", body, credentials:"same-origin", cache:"no-store"});
      const payload = await result.json();
      if (result.ok && checking && payload.open) location.replace("/");
      else if (result.ok && !checking) changeStage(true, payload.message);
      else {
        status.textContent = payload.message || "Die Anfrage konnte nicht abgeschlossen werden.";
        if (checking && result.status === 403) code.setAttribute("aria-invalid", "true");
      }
    } catch {
      status.textContent = "Die Verbindung ist fehlgeschlagen. Bitte versuche es erneut.";
    } finally {
      submit.disabled = false;
      working = false;
    }
  });
}
