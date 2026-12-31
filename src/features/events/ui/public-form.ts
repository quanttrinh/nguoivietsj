import type { PublicForm } from "~/features/events/domain/forms/public-form";

/** The API client describes the same form with another type. This is the one place that converts it. */
export function asPublicForm(value: object): PublicForm {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Hono's JSONParsed type has the same shape.
  return value as PublicForm;
}
