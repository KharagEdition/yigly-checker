// Fields that are never checked (plan §7.3). A fixed, published list, not "best effort".
// Desktop's privacy.rs has the same word list for secret fields.

export type FieldKind = "textarea" | "contenteditable";

export type SkipReason =
  | "not-editable"
  | "input"
  | "secret"
  | "opt-out"
  | "code-editor"
  | "too-small"
  | "read-only";

const SECRET_AUTOCOMPLETE = /(^|\s)(current-password|new-password|one-time-code|cc-[a-z-]+)(\s|$)/i;
// Name/id/label words that mark a secret field (Desktop privacy.rs SECRET_FIELD_WORDS + password words).
const SECRET_WORDS = /(^|[^a-z])(password|passwort|passcode|passphrase|pwd|passwd|otp|totp|pin|cvv|cvc|csc|ssn|iban|2fa|mfa|cardnumber|card-number|card_number|ccnum)([^a-z]|$)/i;
const CODE_EDITOR = ".CodeMirror, .cm-editor, .cm-content, .monaco-editor, .ace_editor";
export const MIN_HEIGHT_PX = 38;

/** The editable root for an element that has focus, or null. */
export function editableRoot(el: Element | null): { el: HTMLElement; kind: FieldKind } | null {
  if (!el) return null;
  if (el instanceof HTMLTextAreaElement) return { el, kind: "textarea" };
  if (el instanceof HTMLElement && el.isContentEditable) {
    // Walk up to the outermost contenteditable host.
    let root: HTMLElement = el;
    while (root.parentElement && root.parentElement.isContentEditable) root = root.parentElement;
    return { el: root, kind: "contenteditable" };
  }
  return null;
}

function secretText(el: Element): boolean {
  const attrs = ["name", "id", "aria-label", "placeholder", "data-testid"].map((a) => el.getAttribute(a) ?? "").join(" ");
  return SECRET_WORDS.test(attrs);
}

/** A form that has a password or card-number field next to this one (plan §7.3). */
function inSecretForm(el: Element): boolean {
  const form = el.closest("form");
  if (!form) return false;
  return Boolean(form.querySelector('input[type="password"], [autocomplete~="cc-number"], [autocomplete~="cc-csc"]'));
}

function optedOut(el: Element): boolean {
  return Boolean(el.closest('[data-yigly="false"], [data-gramm="false"], [data-gramm_editor="false"], [data-enable-grammarly="false"]'));
}

/** Why this element must not be read, or null when it may be checked. */
export function skipReason(el: Element, height: number = (el as HTMLElement).getBoundingClientRect?.().height ?? 0): SkipReason | null {
  if (el instanceof HTMLInputElement) return "input";
  if (el instanceof HTMLTextAreaElement) {
    if (el.readOnly || el.disabled) return "read-only";
  } else if (!(el instanceof HTMLElement) || !el.isContentEditable) {
    return "not-editable";
  }
  if (el.getAttribute("type") === "password") return "secret";
  const ac = el.getAttribute("autocomplete") ?? "";
  if (SECRET_AUTOCOMPLETE.test(ac) || /password/i.test(ac)) return "secret";
  if (secretText(el) || inSecretForm(el)) return "secret";
  if (optedOut(el)) return "opt-out";
  if (el.closest(CODE_EDITOR)) return "code-editor";
  if (el.getAttribute("aria-readonly") === "true" || el.getAttribute("aria-disabled") === "true") return "read-only";
  // Only for textareas: a one-line textarea is an input in disguise. Rich-text composers (Slack,
  // WhatsApp, ProseMirror) start one line high and grow, so the height rule would skip them.
  if (el instanceof HTMLTextAreaElement && height < MIN_HEIGHT_PX) return "too-small";
  return null;
}
