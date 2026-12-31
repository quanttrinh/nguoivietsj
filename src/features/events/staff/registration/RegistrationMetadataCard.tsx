import type { JSX } from "preact";

import { defaultValueText } from "~/features/events/domain/presentation";
import { useStaffT } from "~/platform/i18n/preact";
import { Detail, DetailList } from "~/platform/ui/DetailList";
import { Panel } from "~/platform/ui/Panel";
import { text } from "~/platform/ui/recipes";

export function RegistrationMetadataCard({
  metadata,
}: {
  metadata: Record<string, unknown>;
}): JSX.Element {
  const t = useStaffT();
  const entries = Object.entries(metadata);

  return (
    <Panel title={t("shared.metadata")} count={entries.length}>
      {entries.length === 0 ? (
        <p class={text.muted}>—</p>
      ) : (
        <DetailList>
          {entries.map(([key, value]) => (
            <Detail key={key} term={key}>
              {defaultValueText(value)}
            </Detail>
          ))}
        </DetailList>
      )}
    </Panel>
  );
}
