// @boundary client
import type { Translator } from "~/platform/i18n/translate";

import { adminCatalogUrl, adminEventUrl, adminHomeUrl } from "./routes";

export interface AdminBreadcrumb {
  label: string;
  href?: string | undefined;
  current?: boolean | undefined;
}

export interface BreadcrumbInput {
  locale: string;
  pathname: string;
  search: string;
  eventTitle: string | null;
  t: Translator;
}

export function subpageLabel(subpage: string, t: Translator): string {
  switch (subpage) {
    case "activity": {
      return t("breadcrumb.activity");
    }
    case "attendees": {
      return t("engineAdmin.attendeeList");
    }
    case "checkin": {
      return t("breadcrumb.checkin");
    }
    case "clone": {
      return t("breadcrumb.clone");
    }
    case "edit": {
      return t("breadcrumb.edit");
    }
    case "form": {
      return t("breadcrumb.form");
    }
    case "qr": {
      return t("breadcrumb.qr");
    }
    case "registration": {
      return t("breadcrumb.registration");
    }
    case "support": {
      return t("breadcrumb.support");
    }
    default: {
      return subpage;
    }
  }
}

/** Pure breadcrumb resolution; the translator is supplied by the caller. */
export function buildAdminBreadcrumbs(input: BreadcrumbInput): AdminBreadcrumb[] {
  const { locale, pathname, search, eventTitle, t } = input;
  const segments = pathname.split("/").filter((segment) => segment.length > 0);

  if (segments[0] !== locale || segments[1] !== "admin") {
    return [];
  }

  const rest = segments.slice(2);
  const root: AdminBreadcrumb = { label: t("shared.administration"), href: adminHomeUrl(locale) };

  if (rest.length === 0) {
    return [{ label: t("shared.administration"), current: true }];
  }
  if (rest[0] === "users") {
    return [{ ...root }, { label: t("shared.userManagement"), current: true }];
  }
  if (rest[0] !== "events") {
    return [];
  }
  if (rest.length === 1) {
    return [{ ...root }, { label: t("shared.eventManagement"), current: true }];
  }

  const events: AdminBreadcrumb = {
    label: t("shared.eventManagement"),
    href: adminCatalogUrl(locale),
  };
  if (rest[1] === "new") {
    return [{ ...root }, events, { label: t("shared.newEvent"), current: true }];
  }
  if (rest[1] !== "view") {
    return [{ ...root }, events];
  }

  const eventParam = new URLSearchParams(search).get("event");
  const event: AdminBreadcrumb = {
    label: eventTitle ?? t("shared.event"),
    href: eventParam === null ? undefined : adminEventUrl(locale, { eventId: eventParam }),
  };
  const subpage = rest[2];
  if (subpage === undefined) {
    return [{ ...root }, events, { label: event.label, current: true }];
  }

  let label: string;
  if (subpage === "ticket-type") {
    label = rest[3] === "edit" ? t("breadcrumb.ticket-type.edit") : t("breadcrumb.ticket-type.new");
  } else {
    label = subpageLabel(subpage, t);
  }
  return [{ ...root }, events, event, { label, current: true }];
}
