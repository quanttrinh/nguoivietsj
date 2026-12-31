import type { JSX } from "preact";
import { useMemo } from "preact/hooks";

import { eventSlugFromPath } from "~/features/events/domain/event-paths";
import { asPublicForm } from "~/features/events/ui/public-form";
import { apiClient, apiErrorMessage, readApiJson } from "~/platform/client/api/client";
import { queryStore } from "~/platform/client/query/registry";
import { useQuery } from "~/platform/client/query/use-query";
import { useLocale, useT, withI18n } from "~/platform/i18n/preact";
import { PageHeader } from "~/platform/ui/PageHeader";

import { Page } from "./page/RegistrationPage";

const getEvent = apiClient.api.events[":slug"].$get;

function eventForm(slug: string, locale: string) {
  return queryStore(`event-form:${slug}`, async () => {
    const { data } = await readApiJson(await getEvent({ param: { slug }, query: { locale } }));
    return data.form === null ? null : asPublicForm(data.form);
  });
}

function PublicRegistration(): JSX.Element | null {
  const t = useT();
  const locale = useLocale();
  // The server renders this page before it knows which event it is for.
  const slug = import.meta.env.SSR ? null : eventSlugFromPath(globalThis.location.pathname);
  const store = useMemo(() => (slug === null ? null : eventForm(slug, locale)), [locale, slug]);
  const { data, error, loading } = useQuery(store);

  if (data !== null) {
    return <Page form={data} />;
  }

  return loading || import.meta.env.SSR ? null : (
    <PageHeader
      title={t("engineRegistration.event.unavailable")}
      intro={apiErrorMessage(error, t("engineRegistration.event.unavailableBody"))}
    />
  );
}

export default withI18n(PublicRegistration);
