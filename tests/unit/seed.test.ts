import { describe, expect, test } from "vitest";

import { checkForm } from "~/features/events/domain/forms/check-form";
import { formSchema } from "~/features/events/domain/forms/form-schema";

import { seedForms } from "../../tools/db/seed";
import { expectSchema } from "./helpers/assertions";

describe("seed fixtures", () => {
  for (const { slug, schema } of seedForms()) {
    test(`${slug} has a valid form schema`, () => {
      expectSchema(schema, formSchema);
      expect(checkForm(schema, ["general"])).toEqual([]);
    });
  }
});
