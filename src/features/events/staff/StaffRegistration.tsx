import type { JSX } from "preact";

import { Page } from "~/features/events/public/registration/page/RegistrationPage";
import { useQuery } from "~/platform/client/query/use-query";
import { useLocale, useStaffT } from "~/platform/i18n/preact";

import { Loaded } from "./shared/Loaded";
import { staffQueries } from "./shared/queries";
import { Screen } from "./shared/Screen";

interface Props {
  eventId: string;
  query: Record<string, string>;
  mode: "preview" | "register";
}

/** The public registration page, either to preview it or to register someone at the desk. */
export default function StaffRegistration({ eventId, mode, query }: Props): JSX.Element {
  const t = useStaffT();
  const locale = useLocale();
  const form = useQuery(staffQueries.preview(eventId, locale, query.version));

  return (
    <Screen
      plain
      eventId={eventId}
      title={
        mode === "preview" ? t("engineAdmin.previewForm") : t("engineAdmin.createRegistration")
      }
    >
      <Loaded query={form} fresh>
        {(data) => <Page form={data} preview={mode === "preview"} staff={mode === "register"} />}
      </Loaded>
    </Screen>
  );
}
