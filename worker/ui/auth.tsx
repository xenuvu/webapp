import {flushSync} from "react-dom";
import {createRoot} from "react-dom/client";
import {REGEXP_ONLY_DIGITS} from "input-otp";
import {InputOTP, InputOTPGroup, InputOTPSlot} from "./input-otp";

export function normalizeCode(value: string) {
  return value.normalize("NFKC").replace(/[\s\u200B-\u200D\uFEFF-]/g, "");
}

let resetInput: (() => void) | undefined;

for (const field of document.querySelectorAll("[data-code-entry]")) {
  const fallback = field.querySelector("input");
  if (!fallback) continue;
  const root = createRoot(field);
  const admin = document.documentElement.dataset.auth === "admin";
  const config = {
    id: fallback.id,
    name: fallback.name,
    autoComplete: fallback.autocomplete,
    required: fallback.required,
    "aria-describedby": fallback.getAttribute("aria-describedby") ?? undefined
  };
  const initiallyInvalid = fallback.getAttribute("aria-invalid") === "true";

  function render(key: number, value: string) {
    flushSync(() => root.render(
      <InputOTP key={key} {...config} maxLength={6} minLength={admin ? 6 : undefined}
        defaultValue={value} inputMode="numeric" spellCheck={false} pattern={REGEXP_ONLY_DIGITS}
        pasteTransformer={normalizeCode} noScriptCSSFallback={null}
        aria-invalid={initiallyInvalid && key === 0 ? true : undefined}
        onInvalid={event => event.currentTarget.setAttribute("aria-invalid", "true")}
        onInput={event => event.currentTarget.removeAttribute("aria-invalid")}>
        <InputOTPGroup aria-hidden="true">
          {Array.from({length: 6}, (_, index) => <InputOTPSlot key={index} index={index}/>)}
        </InputOTPGroup>
      </InputOTP>
    ));
  }

  let version = 0;
  render(version, fallback.value);
  field.dataset.enhanced = "";
  resetInput = () => render(++version, "");
}

export function resetCode() {
  resetInput?.();
}

if (document.documentElement.dataset.auth === "admin") {
  for (const form of document.querySelectorAll<HTMLFormElement>('.auth-form[method="post"]')) {
    const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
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
