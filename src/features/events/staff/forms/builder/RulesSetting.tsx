import type { JSX } from "preact";

import { type Question, type ShowRule } from "~/features/events/domain/forms/form";
import { LIMITS } from "~/features/events/domain/limits";
import { localized } from "~/features/events/domain/localized";
import type { LocalizedText } from "~/features/events/domain/types";
import { useStaffT } from "~/platform/i18n/preact";
import { layout, text } from "~/platform/ui/recipes";

import { Field } from "../Field";

export interface RuleSources {
  tickets: readonly { key: string; label: LocalizedText }[];
  /** Questions above this one. */
  questions: readonly Question[];
}

interface Source {
  id: string;
  label: string;
  rule: ShowRule;
  /** Answers to pick from. Empty for a ticket, which is either chosen or not. */
  answers: { value: string | boolean; label: string }[];
}

function sourceId(rule: ShowRule) {
  return "ticket" in rule ? `ticket:${rule.ticket}` : `question:${rule.question}`;
}

/** Rules that decide when a question is shown. Every rule must match. */
export function RulesSetting({
  rules,
  sources: { questions, tickets },
  language,
  onChange,
}: {
  rules: readonly ShowRule[];
  sources: RuleSources;
  language: string;
  onChange: (rules: ShowRule[]) => void;
}): JSX.Element | null {
  const t = useStaffT();
  const hasTickets = questions.some(({ type }) => type === "tickets");
  const sources: Source[] = [];

  for (const { key, label } of hasTickets ? tickets : []) {
    const rule = { ticket: key };
    const name = `${t("engineAdmin.ruleTicket")}: ${localized(label, language, key)}`;
    sources.push({ id: sourceId(rule), label: name, rule, answers: [] });
  }

  for (const question of questions) {
    if (question.type === "checkbox" || "options" in question) {
      const answers: Source["answers"] =
        "options" in question
          ? question.options.map(({ label, value }) => ({
              value,
              label: localized(label, language, value),
            }))
          : [
              { value: true, label: t("shared.yes") },
              { value: false, label: t("engineAdmin.no") },
            ];
      const first = answers[0];

      if (first !== undefined) {
        const rule = { question: question.key, is: [first.value] };
        const label = localized(question.label, language, question.key);
        sources.push({ id: sourceId(rule), label, rule, answers });
      }
    }
  }

  const unused = sources.filter(({ id }) => !rules.some((rule) => sourceId(rule) === id));

  if (sources.length === 0 && rules.length === 0) {
    return null;
  }

  return (
    <fieldset class={layout.group}>
      <legend class={text.strong}>{t("engineAdmin.rules")}</legend>
      {rules.length === 0 ? null : <p class={text.muted}>{t("engineAdmin.rulesHelp")}</p>}
      {rules.map((rule, index) => {
        const id = sourceId(rule);
        const source = sources.find((item) => item.id === id);

        return (
          <div key={id} class={layout.between}>
            <div class={layout.row}>
              <span class={text.body}>{source?.label ?? id}</span>
              {"question" in rule
                ? source?.answers.map(({ label, value }) => (
                    <qui-checkbox
                      key={String(value)}
                      checked={rule.is.includes(value)}
                      oncheckedchange={(event) => {
                        const others = rule.is.filter((answer) => answer !== value);
                        const is = event.detail.checked ? [...others, value] : others;

                        // A rule needs at least one answer.
                        onChange(
                          rules.with(index, { ...rule, is: is.length === 0 ? rule.is : is }),
                        );
                      }}
                    >
                      {label}
                    </qui-checkbox>
                  ))
                : null}
            </div>
            <qui-button
              variant="text"
              size="sm"
              onClick={() => {
                onChange(rules.toSpliced(index, 1));
              }}
            >
              {t("shared.remove")}
            </qui-button>
          </div>
        );
      })}
      {unused.length === 0 || rules.length >= LIMITS.form.showRules ? null : (
        <Field label={t("engineAdmin.ruleAdd")}>
          <qui-select
            value={[]}
            items={unused.map(({ id, label }) => ({ value: id, label, disabled: false }))}
            onvaluechange={(event) => {
              const chosen = unused.find(({ id }) => id === event.detail.value[0]);

              if (chosen !== undefined) {
                onChange([...rules, chosen.rule]);
              }
            }}
          />
        </Field>
      )}
    </fieldset>
  );
}
