import type { JSX } from "preact";

import { localized } from "~/features/events/domain/localized";
import { staffQueries } from "~/features/events/staff/shared/queries";
import { eventUrl } from "~/features/events/staff/shared/routes";
import { useLiveEvent } from "~/features/events/staff/shared/use-live-event";
import {
  RegistrationAnswersCard,
  RegistrationContactCard,
  RegistrationOverviewCard,
  RegistrationTicketsCard,
} from "~/features/events/ui/RegistrationOverviewCards";
import { useQuery } from "~/platform/client/query/use-query";
import { useLocale, useStaffT } from "~/platform/i18n/preact";
import { layout } from "~/platform/ui/recipes";
import { dateTimeFormatter, moneyFormatter } from "~/platform/utils/format";

import { Loaded } from "../shared/Loaded";
import { Screen } from "../shared/Screen";
import RegistrationActions from "./RegistrationActions";
import { RegistrationEmailsCard } from "./RegistrationEmailsCard";
import { RegistrationMetadataCard } from "./RegistrationMetadataCard";

export default function AdminRegistration({
  eventId,
  registrationId,
}: {
  eventId: string;
  registrationId: string;
}): JSX.Element {
  useLiveEvent(eventId);
  const t = useStaffT();
  const locale = useLocale();
  const query = useQuery(staffQueries.registration(eventId, registrationId));

  return (
    <Screen
      eventId={eventId}
      title={t("shared.registrationDetails")}
      intro={t("engineAdmin.registrationDetailIntro")}
      actions={
        <>
          <qui-button
            variant="outlined"
            href={eventUrl(locale, eventId, `registrations/${registrationId}/qr`)}
          >
            {t("shared.qRCode")}
          </qui-button>
          <qui-button variant="outlined" href={eventUrl(locale, eventId, "registrations")}>
            {t("engineAdmin.supportLink")}
          </qui-button>
        </>
      }
    >
      <Loaded query={query}>
        {({ data: { answerFields, checkin, currency, emails, event, payment, registration } }) => {
          const { defaultLocale, timezone, title } = event;
          const money = moneyFormatter(locale, currency);
          const dateTime = dateTimeFormatter(locale, timezone);

          return (
            <>
              <RegistrationOverviewCard
                title={registration.fullName}
                eventTitle={localized(title, locale, "", defaultLocale)}
                registration={registration}
                payment={payment}
                checkinStatusText={
                  checkin === null
                    ? t("shared.notCheckedIn")
                    : `${t("shared.checkedIn")} · ${dateTime.format(new Date(checkin.checkedInAt))}`
                }
                money={money}
                dateTime={dateTime}
              />
              <RegistrationActions registration={registration} money={money} />
              <div class={layout.halves}>
                <RegistrationContactCard contact={registration} />
                <RegistrationTicketsCard
                  tickets={registration.tickets}
                  defaultLocale={defaultLocale}
                  money={money}
                />
                <RegistrationAnswersCard
                  answers={registration.answers}
                  answerFields={answerFields}
                  defaultLocale={defaultLocale}
                />
                <RegistrationEmailsCard emails={emails} dateTime={dateTime} />
                <RegistrationMetadataCard metadata={registration.metadata} />
              </div>
            </>
          );
        }}
      </Loaded>
    </Screen>
  );
}
