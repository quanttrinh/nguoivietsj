/** Helpers for native controls and form-associated qui custom elements. */

type FocusableControl = HTMLElement & {
  focusControl: (options?: FocusOptions) => Promise<void>;
};

function isFocusableControl(element: HTMLElement): element is FocusableControl {
  return "focusControl" in element;
}

/** Read a named field from a form, including form-associated qui custom elements. */
export function readFormValue(form: HTMLFormElement, name: string): string {
  const value = new FormData(form).get(name);

  return typeof value === "string" ? value : "";
}

/** Read a named checkbox from a form, including form-associated qui custom elements. */
export function readFormChecked(form: HTMLFormElement, name: string): boolean {
  return new FormData(form).has(name);
}

/** Focus the inner control of a native or qui form control. */
export async function focusControl(element: HTMLElement | null): Promise<void> {
  if (element === null) {
    return;
  }

  // A control that was just added may not be loaded yet.
  if (element.localName.startsWith("qui-")) {
    await customElements.whenDefined(element.localName);
  }

  if (isFocusableControl(element)) {
    await element.focusControl();
    return;
  }

  element.focus();
}
