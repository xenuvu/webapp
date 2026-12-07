export function normalizeCode(value) {
  return value.normalize("NFKC").replace(/[\s\u200B-\u200D\uFEFF-]/g, "");
}

for (const field of document.querySelectorAll("[data-code-entry]")) {
  const input = field.querySelector("input");
  const display = document.createElement("div");
  display.className = "code-slots";
  display.setAttribute("aria-hidden", "true");
  const slots = Array.from({length: 6}, () => {
    const slot = document.createElement("span");
    slot.className = "code-slot";
    display.append(slot);
    return slot;
  });
  field.prepend(display);
  field.dataset.enhanced = "";

  function render() {
    const selectionStart = input.selectionStart ?? input.value.length;
    const selectionEnd = input.selectionEnd ?? selectionStart;
    const active = document.activeElement === input;
    slots.forEach((slot, index) => {
      const digit = input.value[index] ?? "";
      if (slot.textContent !== digit) slot.textContent = digit;
      slot.toggleAttribute("data-filled", Boolean(digit));
      const selected = selectionStart === selectionEnd
        ? index === Math.min(selectionStart, slots.length - 1)
        : index >= selectionStart && index < selectionEnd;
      slot.toggleAttribute("data-current", active && selected);
    });
  }

  input.addEventListener("input", event => {
    if (event.isComposing) return;
    const digits = normalizeCode(input.value).replace(/[^0-9]/g, "").slice(0, slots.length);
    if (digits !== input.value) {
      const caret = normalizeCode(input.value.slice(0, input.selectionStart)).replace(/[^0-9]/g, "").length;
      input.value = digits;
      input.setSelectionRange(caret, caret);
    }
    input.removeAttribute("aria-invalid");
    render();
  });
  input.addEventListener("compositionend", () => input.dispatchEvent(new Event("input")));
  input.addEventListener("invalid", () => input.setAttribute("aria-invalid", "true"));
  for (const event of ["focus", "blur", "select", "keyup"]) input.addEventListener(event, render);
  input.addEventListener("click", event => {
    if (event.detail === 1 && input.selectionStart === input.selectionEnd) {
      const cell = slots.findIndex(slot => event.clientX <= slot.getBoundingClientRect().right);
      const caret = cell < 0 ? input.value.length : Math.min(cell, input.value.length);
      input.setSelectionRange(caret, caret);
    }
    render();
  });
  addEventListener("pageshow", render);
  render();
}

if (document.documentElement.dataset.auth === "admin") {
  const code = document.querySelector("#code");
  code.pattern = "[0-9]{6}";
  code.title = "Sechs Ziffern eingeben";
  for (const form of document.querySelectorAll('.auth-form[method="post"]')) {
    const submit = form.querySelector('button[type="submit"]');
    form.addEventListener("submit", event => {
      if (form.getAttribute("aria-busy") === "true") {
        event.preventDefault();
        return;
      }
      form.setAttribute("aria-busy", "true");
      submit.disabled = true;
    });
    addEventListener("pageshow", () => {
      form.removeAttribute("aria-busy");
      submit.disabled = false;
    });
  }
}
