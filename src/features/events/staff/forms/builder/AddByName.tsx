import type { JSX } from "preact";
import { useState } from "preact/hooks";

import { LIMITS } from "~/features/events/domain/limits";
import { layout } from "~/platform/ui/recipes";

import { Field } from "../Field";

/** One text field and a button that adds something with that name. */
export function AddByName({
  label,
  button,
  optional = false,
  onAdd,
}: {
  label: string;
  button: string;
  optional?: boolean;
  onAdd: (name: string) => void;
}): JSX.Element {
  const [name, setName] = useState("");
  const canAdd = optional || name.trim() !== "";

  function add() {
    if (canAdd) {
      onAdd(name.trim());
      setName("");
    }
  }

  return (
    <div class={layout.withAction}>
      <Field label={label}>
        <qui-input
          value={name}
          maxLength={LIMITS.form.text}
          onvaluechange={(event) => {
            setName(event.detail.value);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.isComposing) {
              add();
            }
          }}
        />
      </Field>
      <qui-button variant="outlined" disabled={!canAdd} onClick={add}>
        {button}
      </qui-button>
    </div>
  );
}
