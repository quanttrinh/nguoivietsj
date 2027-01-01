import type { ComponentChildren, JSX } from "preact";

/** Compact 3-dot menu button for table rows and builder items. */
export function ActionMenu({
  label,
  disabled = false,
  children,
}: {
  label: string;
  disabled?: boolean;
  children: ComponentChildren;
}): JSX.Element {
  return (
    <qui-menu placement="bottom-end">
      <qui-button
        slot="trigger"
        type="button"
        variant="text"
        size="sm"
        iconOnly
        disabled={disabled}
        accessibleLabel={label}
      >
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
          <circle cx="3" cy="8" r="1.5" />
          <circle cx="8" cy="8" r="1.5" />
          <circle cx="13" cy="8" r="1.5" />
        </svg>
      </qui-button>
      {children}
    </qui-menu>
  );
}
