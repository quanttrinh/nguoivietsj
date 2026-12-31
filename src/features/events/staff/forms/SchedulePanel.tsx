import type { JSX } from "preact";
import { useState } from "preact/hooks";

import type { EventDetail } from "~/features/events/domain/types";
import { useStaffT } from "~/platform/i18n/preact";
import { Panel } from "~/platform/ui/Panel";
import { layout } from "~/platform/ui/recipes";

import { toEventLocal } from "./event-date-time";
import { Field } from "./Field";
import "~/platform/ui/define-date-controls";

/** A date and a time, which are only valid together. */
function DateTimeFields({
  name,
  dateLabel,
  timeLabel,
  value,
  timezone,
}: {
  name: string;
  dateLabel: string;
  timeLabel: string;
  value: string | null;
  timezone: string;
}): JSX.Element {
  const [initial] = useState(() => toEventLocal(value, timezone));
  const [date, setDate] = useState(initial.date);
  const [time, setTime] = useState(initial.time);

  return (
    <>
      <Field required={time !== ""} label={dateLabel}>
        <qui-date-picker
          name={`${name}-date`}
          defaultValue={initial.date}

          onvaluechange={(event) => {
            setDate(event.detail.value);
          }}
        />
      </Field>
      <Field required={date !== ""} label={timeLabel}>
        <qui-time-picker
          name={`${name}-time`}
          defaultValue={initial.time}

          onvaluechange={(event) => {
            setTime(event.detail.value);
          }}
        />
      </Field>
    </>
  );
}

export function SchedulePanel({ source }: { source: EventDetail | null }): JSX.Element {
  const t = useStaffT();
  const [timezone] = useState(
    () => source?.timezone ?? new Intl.DateTimeFormat().resolvedOptions().timeZone,
  );

  return (
    <Panel title={t("engineAdmin.schedule")} description={t("engineAdmin.scheduleHelp")}>
      <div class={layout.halves}>
        <DateTimeFields
          name="startsAt"
          dateLabel={t("engineAdmin.startDate")}
          timeLabel={t("engineAdmin.startTime")}
          value={source?.startsAt ?? null}
          timezone={timezone}
        />
        <DateTimeFields
          name="endsAt"
          dateLabel={t("engineAdmin.endDate")}
          timeLabel={t("engineAdmin.endTime")}
          value={source?.endsAt ?? null}
          timezone={timezone}
        />
        <Field required label={t("engineAdmin.timezone")}>
          <qui-input name="timezone" defaultValue={timezone} />
        </Field>
      </div>
    </Panel>
  );
}
