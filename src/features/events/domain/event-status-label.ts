import type { Translator } from "~/platform/i18n/translate";

import type { EventStatus } from "./constants";

export const eventStatusLabel = (status: EventStatus, t: Translator): string =>
  t(`shared.${status}`);
