import type { Translator } from "~/platform/i18n/translate";

import type { EventStatus } from "./constants";

export function eventStatusLabel(status: EventStatus, t: Translator): string {
  return t(`shared.${status}`);
}
