import type { InferResponseType } from "hono/client";
import type { JSX } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { css, cva } from "styled-system/css";
import { hstack } from "styled-system/patterns";

import { useCan } from "~/features/auth/client/session";
import { LIMITS } from "~/features/events/domain/limits";
import { localized } from "~/features/events/domain/localized";
import { refreshEvent, staffQueries } from "~/features/events/staff/shared/queries";
import { useLiveEvent } from "~/features/events/staff/shared/use-live-event";
import {
  ApiRequestError,
  apiClient,
  apiErrorMessage,
  readApiJson,
} from "~/platform/client/api/client";
import { useQuery } from "~/platform/client/query/use-query";
import { useLocale, useStaffT } from "~/platform/i18n/preact";
import { Notice } from "~/platform/ui/Notice";
import { layout, text } from "~/platform/ui/recipes";
import { moneyFormatter, timeFormatter } from "~/platform/utils/format";
import { isUuidV7 } from "~/platform/utils/uuid";

import { Loaded } from "../shared/Loaded";
import { Screen } from "../shared/Screen";
import { useQrCamera } from "./use-qr-camera";
import "~/platform/ui/define-form-controls";

const api = apiClient.api.admin.events[":eventId"];
const registrationApi = api.registrations[":registrationId"];

type CheckIns = InferResponseType<(typeof api)["check-ins"]["$get"], 200>["data"];
type Person = Pick<CheckIns["arrivals"][number], "id" | "fullName" | "tickets">;

type Outcome =
  | { kind: "arrived" | "already"; person: Person }
  | { kind: "owes"; person: Person; amount: number }
  | { kind: "refused"; message: string };

const PAYMENT_REQUIRED = 402;
const SEARCH_DELAY_MS = 300;

const styles = {
  page: css({ display: "grid", gap: "5", maxW: "2xl" }),
  camera: css({
    pos: "relative",
    display: "grid",
    placeItems: "center",
    overflow: "hidden",
    rounded: "2xl",
    bgColor: "onSurface",
    h: { base: "64", md: "80" },
  }),
  video: css({ pos: "absolute", inset: "0", boxSize: "full", objectFit: "cover" }),
  list: css({ display: "grid", listStyle: "none" }),
  row: hstack({
    justifyContent: "space-between",
    gap: "4",
    py: "3",
    borderBlockEndWidth: "thin",
    borderBlockEndStyle: "solid",
    borderColor: "outlineVariant",
  }),
  fullButton: css({ display: "block", "&::part(button)": { w: "full" } }),
};

const target = cva({
  base: {
    pos: "relative",
    boxSize: "40",
    rounded: "xl",
    borderWidth: "thick",
    borderStyle: "solid",
    borderColor: "white",
  },
  variants: {
    outcome: {
      arrived: { borderColor: "tertiaryContainer" },
      already: { borderColor: "gold.400" },
      owes: { borderColor: "gold.400" },
      refused: { borderColor: "error" },
    },
  },
});

/** The registration ID in a QR code: on its own, or at the end of a link. */
function registrationIdIn(code: string): string | null {
  const trimmed = code.trim();
  const pathname = URL.parse(trimmed)?.pathname ?? trimmed;
  const id = pathname.split("/").findLast((segment) => segment.length > 0) ?? "";

  return isUuidV7(id) ? id : null;
}

export default function AdminCheckin({ eventId }: { eventId: string }): JSX.Element {
  useLiveEvent(eventId);
  const t = useStaffT();
  const locale = useLocale();
  const canTakePayment = useCan()("payments");
  const [search, setSearch] = useState("");
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [busy, setBusy] = useState(false);

  useEffect(
    () => () => {
      clearTimeout(searchTimerRef.current);
    },
    [],
  );
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const checkIns = useQuery(staffQueries.checkIns(eventId, search));
  const event = checkIns.data?.event;
  const counts = checkIns.data?.counts;
  const money = moneyFormatter(locale, event?.currency ?? "CAD");

  /** Show why someone can't come in yet. Unpaid people get their name and what they owe. */
  async function explain(error: unknown, registrationId: string, fallback: string) {
    if (error instanceof ApiRequestError && error.status === PAYMENT_REQUIRED) {
      const { data } = await readApiJson(
        await api["check-ins"].$get({ param: { eventId }, query: { q: registrationId } }),
      );
      const [person] = data.arrivals;

      if (person !== undefined) {
        setOutcome({ kind: "owes", person, amount: person.amountOwed });
        return;
      }
    }

    console.error(error);
    setOutcome({ kind: "refused", message: apiErrorMessage(error, fallback) });
  }

  async function run(
    registrationId: string,
    fallback: string,
    action: () => Promise<Outcome | null>,
  ): Promise<void> {
    if (busy) {
      return;
    }

    setBusy(true);
    try {
      setOutcome(await action());
      refreshEvent(eventId);
    } catch (error) {
      try {
        await explain(error, registrationId, fallback);
      } catch (error_) {
        console.error(error_);
        setOutcome({ kind: "refused", message: apiErrorMessage(error_, fallback) });
      }
    } finally {
      setBusy(false);
    }
  }

  async function checkIn(registrationId: string, paysCash = false): Promise<void> {
    const param = { eventId, registrationId };

    await run(registrationId, t("engineCheckin.checkinFailed"), async () => {
      if (paysCash) {
        await readApiJson(await registrationApi.payment.$post({ param, json: { method: "cash" } }));
      }

      const { data } = await readApiJson(await registrationApi.checkin.$post({ param }));
      return { kind: data.alreadyCheckedIn ? "already" : "arrived", person: data.registration };
    });
  }

  async function undo(registrationId: string): Promise<void> {
    await run(registrationId, t("engineCheckin.undoFailed"), async () => {
      await readApiJson(
        await registrationApi.checkin.$delete({ param: { eventId, registrationId } }),
      );
      return null;
    });
  }

  const camera = useQrCamera((code) => {
    const registrationId = registrationIdIn(code);

    if (registrationId === null) {
      setOutcome({ kind: "refused", message: t("engineCheckin.invalidCode") });
    } else {
      void checkIn(registrationId);
    }
  });

  function people({ tickets }: Person): string {
    return tickets
      .map(
        ({ key, label, quantity }) =>
          `${quantity} × ${localized(label, locale, key, event?.defaultLocale)}`,
      )
      .join(", ");
  }

  return (
    <Screen
      eventId={eventId}
      title={t("engineCheckin.title")}
      intro={
        counts === undefined
          ? "…"
          : `${counts.arrived} / ${counts.sold} ${t("engineCheckin.arrived")}`
      }
    >
      <div class={styles.page}>
        <div class={styles.camera}>
          <video ref={camera.videoRef} class={styles.video} playsinline muted />
          <div class={target(outcome === null ? {} : { outcome: outcome.kind })} />
        </div>

        {camera.failed ? (
          <Notice tone="warning">
            <div class={layout.between}>
              {t("engineCheckin.cameraError")}
              <qui-button size="sm" variant="outlined" onClick={camera.retry}>
                {t("engineCheckin.startCamera")}
              </qui-button>
            </div>
          </Notice>
        ) : null}

        <div class={layout.tight} aria-live="assertive">
          {outcome === null ? (
            <p class={text.body}>{t("engineCheckin.point")}</p>
          ) : (
            <OutcomeCard
              outcome={outcome}
              busy={busy}
              canTakePayment={canTakePayment}
              money={money}
              people={people}
              onUndo={(id) => void undo(id)}
              onPaid={(id) => void checkIn(id, true)}
              onSkip={() => {
                setOutcome(null);
              }}
            />
          )}
        </div>

        <qui-field>
          <qui-field-label>{t("engineCheckin.find")}</qui-field-label>
          <qui-input
            name="q"
            autocomplete="off"
            maxLength={LIMITS.search.query}
            onvaluechange={({ detail }) => {
              clearTimeout(searchTimerRef.current);
              searchTimerRef.current = setTimeout(() => {
                setSearch(detail.value.trim());
              }, SEARCH_DELAY_MS);
            }}
          />
        </qui-field>

        <Loaded query={checkIns}>
          {({ arrivals, event: { timezone } }) => (
            <section class={layout.tight}>
              <h2 class={text.subtitle}>
                {search === "" ? t("engineCheckin.recent") : t("engineAdmin.results")}
              </h2>
              {arrivals.length === 0 ? (
                <p class={text.muted}>{t("engineAdmin.noResults")}</p>
              ) : null}
              <ul class={styles.list}>
                {arrivals.map((person) => (
                  <li key={person.id} class={styles.row}>
                    <div>
                      <p class={text.strong}>{person.fullName}</p>
                      <p class={text.caption}>{people(person)}</p>
                    </div>
                    {person.checkedInAt === null ? (
                      <qui-button
                        size="sm"
                        variant="outlined"
                        disabled={busy || person.cancelled}
                        onClick={() => void checkIn(person.id)}
                      >
                        {person.cancelled ? t("shared.registrationCancelled") : t("shared.checkIn")}
                      </qui-button>
                    ) : (
                      <span class={text.caption}>
                        {timeFormatter(locale, timezone).format(new Date(person.checkedInAt))}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </Loaded>
      </div>
    </Screen>
  );
}

function OutcomeCard({
  outcome,
  busy,
  canTakePayment,
  money,
  people,
  onUndo,
  onPaid,
  onSkip,
}: {
  outcome: Outcome;
  busy: boolean;
  canTakePayment: boolean;
  money: Intl.NumberFormat;
  people: (person: Person) => string;
  onUndo: (id: string) => void;
  onPaid: (id: string) => void;
  onSkip: () => void;
}): JSX.Element {
  const t = useStaffT();

  if (outcome.kind === "refused") {
    return <Notice tone="error">{outcome.message}</Notice>;
  }

  const { person } = outcome;

  if (outcome.kind === "owes") {
    const amount = money.format(outcome.amount / 100);

    return (
      <>
        <Notice tone="warning">
          <p>{t("engineCheckin.paymentNeeded")}</p>
          <p class={text.heading}>{person.fullName}</p>
          <p>
            {people(person)} · {t("engineCheckin.owes")} <strong>{amount}</strong>
          </p>
        </Notice>
        <div class={layout.stack}>
          {canTakePayment ? (
            <qui-button
              class={styles.fullButton}
              variant="filled"
              disabled={busy}
              onClick={() => {
                onPaid(person.id);
              }}
            >
              {t("engineCheckin.recordCash")} · {amount}
            </qui-button>
          ) : (
            <p class={text.body}>{t("engineCheckin.payFirst")}</p>
          )}
          <qui-button class={styles.fullButton} variant="outlined" onClick={onSkip}>
            {t("engineCheckin.skip")}
          </qui-button>
        </div>
      </>
    );
  }

  const isNew = outcome.kind === "arrived";

  return (
    <>
      <Notice tone={isNew ? "success" : "warning"}>
        <p>{isNew ? t("shared.checkedIn") : t("engineCheckin.alreadyCheckedIn")}</p>
        <p class={text.heading}>{person.fullName}</p>
        <p>{people(person)}</p>
      </Notice>
      <div class={layout.between}>
        <span class={text.muted}>{t("engineCheckin.ready")}</span>
        <qui-button
          variant="text"
          disabled={busy}
          onClick={() => {
            onUndo(person.id);
          }}
        >
          {t("engineCheckin.undo")}
        </qui-button>
      </div>
    </>
  );
}
