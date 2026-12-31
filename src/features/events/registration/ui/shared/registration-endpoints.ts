// @boundary client
import { eventSlugFromPath } from "~/features/events/domain/event-paths";
import type { Locale } from "~/platform/i18n";

interface Props {
  locale: Locale;
  preview?: boolean;
  staff?: boolean;
}

export type RegistrationRequest =
  | { kind: "public"; slug: string; locale: string }
  | { kind: "preview"; eventId: string; locale: string; version: string | null }
  | { kind: "staff"; eventId: string; locale: string; version: string | null };

export function registrationRequest(
  props: Props,
  location: Pick<Location, "pathname" | "search">,
): RegistrationRequest | null {
  const params = new URLSearchParams(location.search);

  if (props.preview === true || props.staff === true) {
    const eventId = params.get("event");

    if (eventId === null) {
      return null;
    }

    return {
      kind: props.staff === true ? "staff" : "preview",
      eventId,
      locale: props.locale,
      version: params.get("version"),
    };
  }

  const slug = eventSlugFromPath(location.pathname);

  return slug === null ? null : { kind: "public", slug, locale: props.locale };
}
