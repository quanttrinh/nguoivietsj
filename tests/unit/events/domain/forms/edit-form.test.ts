import { describe, expect, test } from "vitest";

import { checkForm, parseForm } from "~/features/events/domain/forms/check-form";
import {
  availableTypes,
  copyQuestion,
  moved,
  moveQuestion,
  nameFrom,
  newChoice,
  newQuestion,
  withText,
} from "~/features/events/domain/forms/edit-form";
import type { Form, Question } from "~/features/events/domain/forms/form";
import { EXAMPLE_FORM, STARTER_FORM } from "~/features/events/domain/forms/starter";

function types(document: Form) {
  return document.sections.map(({ questions }) => questions.map(({ type }) => type));
}
function form(...sections: Question["type"][][]): Form {
  return {
    version: 5,
    sections: sections.map((questions) => ({
      questions: questions.map((type) =>
        newQuestion(STARTER_FORM, type, { label: type, locale: "en" }),
      ),
    })),
  };
}

describe("keys", () => {
  test.each([
    ["T-shirt size", "tShirtSize"],
    ["Dị ứng đồ ăn", "diUngDoAn"],
    ["2 drinks", "drinks"],
    ["???", "question"],
    ["constructor", "constructor2"],
  ])("%s becomes %s", (label, key) => {
    expect(nameFrom(label, [], "question")).toBe(key);
  });

  test("the same label gets a different key", () => {
    expect(nameFrom("Size", ["size", "size2"], "question")).toBe("size3");
  });

  test("choices with the same label get different values", () => {
    const first = newChoice("Small", "en", []);

    expect(newChoice("Small", "en", [first]).value).toBe("small2");
  });
});

test("every type of new question can be saved", () => {
  const empty: Form = { version: 5, sections: [{ questions: [] }] };

  for (const type of availableTypes(empty)) {
    for (const label of ["", "Label"]) {
      const question = newQuestion(empty, type, { label, locale: "vi" });

      expect(parseForm({ version: 5, sections: [{ questions: [question] }] })).toHaveProperty(
        "form",
      );
    }
  }
});

test("a new question with a label is ready to publish", () => {
  const question = newQuestion(EXAMPLE_FORM, "text", { label: "Skills", locale: "en" });
  const next: Form = {
    ...EXAMPLE_FORM,
    sections: [...EXAMPLE_FORM.sections, { questions: [question] }],
  };

  expect(question).toHaveProperty("key", "skills2");
  expect(checkForm(next, ["general"])).toEqual([]);
});

test("a copied question gets its own key", () => {
  const size = { type: "text", key: "tshirtSize", label: { en: "Size" } } as const;
  const start: Form = { version: 5, sections: [{ questions: [size] }] };

  expect(copyQuestion(start, size)).toEqual({ ...size, key: "tshirtSize2" });
});

test("built-in questions can only be added once", () => {
  expect(availableTypes(STARTER_FORM)).toContain("address");
  expect(availableTypes(STARTER_FORM)).not.toContain("name");
});

test("clearing a translation removes the language", () => {
  expect(withText({ en: "Size", vi: "Cỡ" }, "vi", "")).toEqual({ en: "Size" });
});

describe("order", () => {
  test("a question moves within its section, then to the next one", () => {
    const start = form(["name", "email"], ["phone"]);
    const once = moveQuestion(start, 0, 0, 1);

    expect(types(once)).toEqual([["email", "name"], ["phone"]]);
    expect(types(moveQuestion(once, 0, 1, 1))).toEqual([["email"], ["name", "phone"]]);
    expect(types(moveQuestion(start, 1, 0, -1))).toEqual([["name", "email", "phone"], []]);
  });

  test("the first and last items stay in place", () => {
    const start = form(["name", "email"]);

    expect(moveQuestion(start, 0, 0, -1)).toEqual(start);
    expect(moveQuestion(start, 0, 1, 1)).toEqual(start);
    expect(moved(["a", "b"], 1, 1)).toEqual(["a", "b"]);
  });
});
