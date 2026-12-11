import {dish, vault} from "@lucasmarkes/hairline";

const illustrations = {dish, vault};
for (const node of document.querySelectorAll<HTMLElement>(".gate-figure[data-hairline]")) {
  const name = node.dataset.hairline as keyof typeof illustrations;
  illustrations[name](node, {label: node.dataset.figureLabel, theme: "dark", intensity: .46});
}

const size = 6;
const incomplete = "Bitte gib den sechsstelligen Code ein.";

function digits(value: string) {
  return value.normalize("NFKC").replace(/[^0-9]/g, "").slice(0, size);
}

function enhanceCode(container: HTMLElement) {
  const input = container.querySelector<HTMLInputElement>("input")!;
  const strip = document.createElement("div");
  strip.className = "gate-cells";
  strip.setAttribute("aria-hidden", "true");
  const slots = Array.from({length: size}, () => {
    const cell = document.createElement("span");
    cell.className = "gate-cell";
    cell.dataset.slot = "input-otp-slot";
    const character = document.createElement("span");
    cell.append(character);
    strip.append(cell);
    return {cell, character};
  });
  container.append(strip);
  container.dataset.enhanced = "";

  function paint() {
    const focused = document.activeElement === input;
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? start;
    const text = input.value;
    for (const [index, {cell, character}] of slots.entries()) {
      const symbol = text[index] ?? "·";
      if (character.textContent !== symbol) character.textContent = symbol;
      cell.dataset.filled = String(index < text.length);
      cell.dataset.active = String(focused && index === Math.min(start, size - 1));
      cell.dataset.selected = String(focused && start < end && index >= start && index < end);
    }
    container.toggleAttribute("data-invalid", input.getAttribute("aria-invalid") === "true");
  }
  function markInvalid(invalid: boolean) {
    if (invalid) input.setAttribute("aria-invalid", "true");
    else input.removeAttribute("aria-invalid");
    paint();
  }

  input.addEventListener("input", () => {
    const value = digits(input.value);
    if (input.value !== value) {
      const caret = digits(input.value.slice(0, input.selectionStart ?? input.value.length)).length;
      input.value = value;
      input.setSelectionRange(caret, caret);
    }
    markInvalid(false);
  });
  input.addEventListener("paste", event => {
    const clipboard = event.clipboardData;
    if (!clipboard) return;
    const value = digits(clipboard.getData("text/plain"));
    event.preventDefault();
    if (!value) return;
    if (value.length === size) input.setRangeText(value, 0, input.value.length, "end");
    else {
      const start = input.selectionStart ?? input.value.length;
      const end = input.selectionEnd ?? start;
      const space = size - input.value.length + end - start;
      input.setRangeText(value.slice(0, space), start, end, "end");
    }
    input.dispatchEvent(new Event("input", {bubbles: true}));
  });
  input.addEventListener("click", event => {
    if (event.detail === 0 || event.shiftKey) return;
    const index = slots.findIndex(({cell}) => {
      const area = cell.getBoundingClientRect();
      return area.left <= event.clientX && event.clientX <= area.right;
    });
    if (index < 0 || input.selectionStart !== input.selectionEnd) return;
    const position = Math.min(input.value.length, index);
    input.setSelectionRange(position, position);
    paint();
  });
  for (const event of ["focus", "blur", "select", "keyup"]) input.addEventListener(event, paint);
  document.addEventListener("selectionchange", () => {
    if (document.activeElement === input) paint();
  });
  input.addEventListener("invalid", () => markInvalid(true));
  paint();

  return {
    input,
    markInvalid,
    reset() {
      input.value = "";
      markInvalid(false);
    }
  };
}

function statusLine(node: HTMLElement, message: string, error = false) {
  node.toggleAttribute("data-error", error);
  node.textContent = message;
}

function highlight(items: NodeListOf<HTMLElement>, current: number) {
  for (const [index, item] of items.entries()) {
    if (index === current) item.setAttribute("aria-current", "step");
    else item.removeAttribute("aria-current");
    item.toggleAttribute("data-done", index < current);
  }
}

function initClass(code: ReturnType<typeof enhanceCode>) {
  const start = document.querySelector<HTMLElement>("#class-start")!;
  const verify = document.querySelector<HTMLElement>("#class-verify")!;
  const requestForm = start.querySelector<HTMLFormElement>("form")!;
  const verifyForm = verify.querySelector<HTMLFormElement>("form")!;
  const visitorName = requestForm.querySelector<HTMLInputElement>("[name=name]")!;
  const confirmedName = verifyForm.querySelector<HTMLInputElement>("[name=name]")!;
  const status = document.querySelector<HTMLElement>("#access-status")!;
  const steps = document.querySelectorAll<HTMLElement>("[data-gate-step]");
  const haveCode = document.querySelector<HTMLButtonElement>("#already-code")!;
  const editName = document.querySelector<HTMLButtonElement>("#change-name")!;
  const actions = [haveCode, editName, ...document.querySelectorAll<HTMLButtonElement>(".gate-action")];
  let pending = false;

  function switchStage(step: number, message = "") {
    start.hidden = step !== 0;
    verify.hidden = step !== 1;
    highlight(steps, step);
    if (step === 1) {
      confirmedName.value = visitorName.value.trim();
      code.reset();
      code.input.focus();
    } else {
      visitorName.focus();
    }
    statusLine(status, message);
  }

  function showPending(form: HTMLFormElement, busy: boolean) {
    pending = busy;
    if (busy) form.setAttribute("aria-busy", "true");
    else form.removeAttribute("aria-busy");
    for (const button of actions) button.disabled = busy;
  }

  visitorName.addEventListener("input", () => {
    visitorName.setCustomValidity("");
    if (status.hasAttribute("data-error")) statusLine(status, "");
  });
  code.input.addEventListener("input", () => {
    if (status.hasAttribute("data-error")) statusLine(status, "");
  });
  code.input.addEventListener("invalid", () => statusLine(status, incomplete, true));

  function validName() {
    if (!visitorName.value.trim()) visitorName.setCustomValidity("Bitte gib deinen Namen ein.");
    return visitorName.reportValidity();
  }

  haveCode.addEventListener("click", () => {
    if (!pending && validName()) switchStage(1);
  });
  editName.addEventListener("click", () => {
    if (!pending) switchStage(0);
  });

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget as HTMLFormElement;
    const verifying = form === verifyForm;
    const name = verifying ? confirmedName.value : visitorName.value.trim();
    if (!verifying && !validName()) return;
    const body = new URLSearchParams({name});
    if (verifying) body.set("code", code.input.value);
    showPending(form, true);
    statusLine(status, verifying ? "Code wird geprüft …" : "Anfrage wird gesendet …");
    let navigating = false;
    try {
      const result = await fetch(form.action, {method: "POST", body, credentials: "same-origin", cache: "no-store"});
      const payload = await result.json() as {open?: boolean; message?: string};
      if (!result.ok || (verifying && !payload.open)) {
        statusLine(status, payload.message || "Die Anfrage konnte nicht abgeschlossen werden.", true);
        if (verifying && result.status === 403) {
          code.markInvalid(true);
          code.input.focus();
          code.input.select();
        }
      } else if (verifying) {
        navigating = true;
        location.replace("/");
      } else {
        switchStage(1, payload.message);
      }
    } catch {
      statusLine(status, "Die Verbindung ist fehlgeschlagen. Bitte versuche es erneut.", true);
    } finally {
      if (!navigating) showPending(form, false);
    }
  }

  requestForm.addEventListener("submit", submit);
  verifyForm.addEventListener("submit", submit);
  addEventListener("pageshow", () => {
    showPending(requestForm, false);
    showPending(verifyForm, false);
  });
}

function initAdmin(code: ReturnType<typeof enhanceCode>) {
  const open = document.querySelector<HTMLElement>("[data-admin-panel]:not([hidden])");
  const steps = document.querySelectorAll<HTMLElement>("[data-admin-step]");
  const index = Array.from(steps).findIndex(item => item.dataset.adminStep === open?.dataset.adminPanel);
  highlight(steps, index);
  const status = document.querySelector<HTMLElement>(".gate-status")!;
  code.input.addEventListener("invalid", () => statusLine(status, incomplete, true));
  code.input.addEventListener("input", () => {
    if (status.hasAttribute("data-error")) statusLine(status, "");
  });
  for (const form of document.querySelectorAll<HTMLFormElement>('.gate-form[method="post"]')) {
    const action = form.querySelector<HTMLButtonElement>('[type="submit"]')!;
    form.addEventListener("submit", event => {
      if (form.getAttribute("aria-busy") === "true") {
        event.preventDefault();
        return;
      }
      form.setAttribute("aria-busy", "true");
      action.disabled = true;
    });
    addEventListener("pageshow", () => {
      form.removeAttribute("aria-busy");
      action.disabled = false;
    });
  }
}

const field = document.querySelector<HTMLElement>("[data-code-entry]");
if (field) {
  const code = enhanceCode(field);
  if (document.documentElement.dataset.auth === "class") initClass(code);
  else initAdmin(code);
}
