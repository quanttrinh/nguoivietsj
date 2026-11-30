// @boundary shared
import type { Translator } from "~/platform/i18n/translate";

import { EVENT_STATUS, type EventStatus } from "./constants";

/** Shared status label; the translator is passed in so keys stay literal for extraction. */
export function eventStatusLabel(status: EventStatus, t: Translator): string {
  switch (status) {
    case EVENT_STATUS.draft: {
      return t("shared.draft");
    }
    case EVENT_STATUS.upcoming: {
      return t("shared.upcoming");
    }
    case EVENT_STATUS.active: {
      return t("shared.active");
    }
    case EVENT_STATUS.archived: {
      return t("shared.archived");
    }
    default: {
      return status;
    }
  }
}
