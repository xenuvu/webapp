import "./scene.js";
import {normalizeCode, resetCode} from "./glaze-auth.js";

const start = document.querySelector("#class-start");
const verify = document.querySelector("#class-verify");
const status = document.querySelector("#access-status");
const startName = start.querySelector("[name=name]");
const codeInput = () => verify.querySelector("[name=code]");
const step = document.querySelector("#class-stage");
const forms = [start.querySelector("form"), verify.querySelector("form")];
let working = false;

function changeStage(hasCode, message = "") {
  start.hidden = hasCode;
  verify.hidden = !hasCode;
  step.textContent = hasCode ? "Schritt 2 von 2" : "Schritt 1 von 2";
  if (hasCode) {
    verify.querySelector("[name=name]").value = startName.value.trim();
    resetCode();
  }
  (hasCode ? codeInput() : startName).focus();
  status.textContent = message;
  status.removeAttribute("data-error");
}
document.querySelector("#already-code").addEventListener("click", () => {
  if (!working && startName.reportValidity()) changeStage(true);
});
document.querySelector("#change-name").addEventListener("click", () => {
  if (!working) changeStage(false);
});
verify.addEventListener("input", () => {
  if (!status.hasAttribute("data-error")) return;
  status.textContent = "";
  status.removeAttribute("data-error");
});

for (const form of forms) {
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (working) return;
    const body = new URLSearchParams(new FormData(form));
    const checking = form === forms[1];
    const code = codeInput();
    if (checking) {
      const pin = normalizeCode(code.value);
      if (!/^\d{6}$/.test(pin)) {
        code.setAttribute("aria-invalid", "true");
        status.dataset.error = "";
        status.textContent = "Bitte gib den sechsstelligen Klassencode ein.";
        code.focus();
        return;
      }
      body.set("code", pin);
    }
    working = true;
    const submit = form.querySelector("[type=submit]");
    submit.disabled = true;
    form.setAttribute("aria-busy", "true");
    status.removeAttribute("data-error");
    status.textContent = checking ? "Code wird geprüft …" : "Anfrage wird gesendet …";
    try {
      const result = await fetch(form.action, {method:"POST", body, credentials:"same-origin", cache:"no-store"});
      const payload = await result.json();
      if (result.ok && checking && payload.open) location.replace("/");
      else if (result.ok && !checking) changeStage(true, payload.message);
      else {
        status.dataset.error = "";
        status.textContent = payload.message || "Die Anfrage konnte nicht abgeschlossen werden.";
        if (checking && result.status === 403) code.setAttribute("aria-invalid", "true");
      }
    } catch {
      status.dataset.error = "";
      status.textContent = "Die Verbindung ist fehlgeschlagen. Bitte versuche es erneut.";
    } finally {
      form.removeAttribute("aria-busy");
      submit.disabled = false;
      working = false;
    }
  });
}
