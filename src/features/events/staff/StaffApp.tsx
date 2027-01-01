import type { JSX } from "preact";
import { lazy, LocationProvider, Route, Router, useLocation } from "preact-iso";
import { css } from "styled-system/css";
import { hstack } from "styled-system/patterns";

import { useCan, useSession } from "~/features/auth/client/session";
import { signOut } from "~/features/auth/client/sign-in";
import { revalidateKeys } from "~/platform/client/query/client";
import { useAction } from "~/platform/client/use-action";
import { useLocale, useStaffT, withI18n } from "~/platform/i18n/preact";
import { Notice } from "~/platform/ui/Notice";
import { PageHeader } from "~/platform/ui/PageHeader";
import { layout } from "~/platform/ui/recipes";
import { isUuidV7 } from "~/platform/utils/uuid";

import { Loaded } from "./shared/Loaded";
import { eventsUrl, eventUrl, staffHomeUrl, usersUrl } from "./shared/routes";
import StaffHome from "./StaffHome";

const AdminActivity = lazy(() => import("./catalog/AdminActivity"));
const AdminAttendees = lazy(() => import("./attendees/AdminAttendees"));
const AdminCatalog = lazy(() => import("./catalog/AdminCatalog"));
const AdminCheckin = lazy(() => import("./checkin/AdminCheckin"));
const AdminEventDetail = lazy(() => import("./detail/AdminEventDetail"));
const AdminMessages = lazy(() => import("./messages/AdminMessages"));
const AdminQr = lazy(() => import("./qr/AdminQr"));
const AdminRegistration = lazy(() => import("./registration/AdminRegistration"));
const AdminSupport = lazy(() => import("./support/AdminSupport"));
const AdminUsers = lazy(() => import("./users/AdminUsers"));
const EventForm = lazy(() => import("./forms/EventForm"));
const FormEditor = lazy(() => import("./forms/FormEditor"));
const StaffRegistration = lazy(() => import("./StaffRegistration"));
const TicketTypeForm = lazy(() => import("./forms/TicketTypeForm"));

const styles = {
  bar: hstack({
    gap: "4",
    justifyContent: "space-between",
    flexWrap: "wrap",
    paddingBlockEnd: "3",
    borderBlockEndWidth: "thin",
    borderBlockEndStyle: "solid",
    borderColor: "outlineVariant",
    _print: { display: "none" },
  }),
  actions: hstack({ gap: "2", justifyContent: "flex-end" }),
  eventTabs: css({ paddingBlockStart: "3", _print: { display: "none" } }),
};

function eventIdFromPath(path: string): string | null {
  const [, , section, resource, id = ""] = path.split("/");

  return section === "admin" && resource === "events" && isUuidV7(id) ? id : null;
}

function EventTabs({ eventId }: { eventId: string }) {
  const t = useStaffT();
  const locale = useLocale();
  const can = useCan();
  const { path } = useLocation();
  const overviewHref = eventUrl(locale, eventId);
  const tabs = [
    { href: overviewHref, label: t("shared.overview"), active: path === overviewHref },
    ...(can("checkIn")
      ? [
          {
            href: eventUrl(locale, eventId, "check-in"),
            label: t("shared.checkIn"),
            active: path === eventUrl(locale, eventId, "check-in"),
          },
        ]
      : []),
    ...(can("registrations")
      ? [
          {
            href: eventUrl(locale, eventId, "registrations"),
            label: t("shared.registrations"),
            active: path.startsWith(eventUrl(locale, eventId, "registrations")),
          },
        ]
      : []),
    ...(can("attendeeExport")
      ? [
          {
            href: eventUrl(locale, eventId, "attendees"),
            label: t("shared.attendees"),
            active: path === eventUrl(locale, eventId, "attendees"),
          },
        ]
      : []),
    ...(can("messages")
      ? [
          {
            href: eventUrl(locale, eventId, "messages"),
            label: t("shared.messages"),
            active: path === eventUrl(locale, eventId, "messages"),
          },
        ]
      : []),
    ...(can("events")
      ? [
          {
            href: eventUrl(locale, eventId, "form"),
            label: t("shared.form"),
            active: path === eventUrl(locale, eventId, "form"),
          },
        ]
      : []),
    ...(can("registrations")
      ? [
          {
            href: eventUrl(locale, eventId, "activity"),
            label: t("shared.activity"),
            active: path === eventUrl(locale, eventId, "activity"),
          },
        ]
      : []),
  ];

  return (
    <div class={styles.eventTabs}>
      <qui-nav orientation="horizontal" accessibleLabel={t("shared.event")}>
        {tabs.map((tab) => (
          <a key={tab.href} href={tab.href} aria-current={tab.active ? "page" : undefined}>
            {tab.label}
          </a>
        ))}
      </qui-nav>
    </div>
  );
}

// After a deployment the old files are gone, so load the page again.
globalThis.addEventListener("vite:preloadError", () => {
  globalThis.location.reload();
});

/** Start each page from its heading, as a full page load would. */
function focusHeading() {
  const heading = document.querySelector<HTMLElement>("#main h1");
  heading?.setAttribute("tabindex", "-1");
  heading?.focus({ preventScroll: true });
}

function StaffActions() {
  const t = useStaffT();
  const locale = useLocale();
  const can = useCan();
  const { path } = useLocation();
  const { notice, pending, run } = useAction();
  const home = staffHomeUrl(locale);
  const events = eventsUrl(locale);
  const users = usersUrl(locale);
  const eventId = eventIdFromPath(path);

  function leave() {
    return run(
      async () => {
        await signOut();
        globalThis.location.assign(`/${locale}/login`);
      },
      { failed: t("engineAdmin.actionFailed") },
    );
  }

  return (
    <>
      <div class={styles.bar}>
        <qui-nav orientation="horizontal" accessibleLabel={t("shared.administration")}>
          <a href={home} aria-current={path === home || path === `${home}/` ? "page" : undefined}>
            {t("shared.administration")}
          </a>
          <a href={events} aria-current={path.startsWith(events) ? "page" : undefined}>
            {t("shared.events")}
          </a>
          {can("staff") ? (
            <a href={users} aria-current={path.startsWith(users) ? "page" : undefined}>
              {t("shared.userManagement")}
            </a>
          ) : null}
        </qui-nav>
        <div class={styles.actions}>
          <qui-button
            variant="text"
            size="sm"
            onClick={() => {
              revalidateKeys(() => true);
            }}
          >
            {t("engineAdmin.refresh")}
          </qui-button>
          <qui-button variant="outlined" size="sm" disabled={pending} onClick={() => void leave()}>
            {t("engineAdmin.logout")}
          </qui-button>
        </div>
      </div>
      {eventId === null ? null : <EventTabs eventId={eventId} />}
      {notice === null ? null : <Notice tone={notice.tone}>{notice.message}</Notice>}
    </>
  );
}

function SignInNeeded() {
  const t = useStaffT();
  const locale = useLocale();
  const { pathname, search } = globalThis.location;
  const params = new URLSearchParams({ redirect: `${pathname}${search}` });

  return (
    <PageHeader title={t("engineAdmin.authRequired")} intro={t("engineAdmin.authRequiredMessage")}>
      <div class={layout.row}>
        <qui-button href={`/${locale}/login?${params.toString()}`} variant="filled">
          {t("engineAdmin.login")}
        </qui-button>
      </div>
    </PageHeader>
  );
}

function NotFound() {
  const t = useStaffT();

  return <PageHeader title={t("site.notFound.title")} intro={t("site.notFound.message")} />;
}

function Screens() {
  const home = staffHomeUrl(useLocale());
  const event = `${home}/events/:eventId`;

  return (
    <Router onRouteChange={focusHeading}>
      <Route path={home} component={StaffHome} />
      <Route path={`${home}/users`} component={AdminUsers} />
      <Route path={`${home}/events`} component={AdminCatalog} />
      <Route path={`${home}/events/new`} component={EventForm} mode="create" />
      <Route path={event} component={AdminEventDetail} />
      <Route path={`${event}/activity`} component={AdminActivity} />
      <Route path={`${event}/attendees`} component={AdminAttendees} />
      <Route path={`${event}/check-in`} component={AdminCheckin} />
      <Route path={`${event}/clone`} component={EventForm} mode="clone" />
      <Route path={`${event}/edit`} component={EventForm} mode="edit" />
      <Route path={`${event}/form`} component={FormEditor} />
      <Route path={`${event}/messages`} component={AdminMessages} />
      <Route path={`${event}/preview`} component={StaffRegistration} mode="preview" />
      <Route path={`${event}/register`} component={StaffRegistration} mode="register" />
      <Route path={`${event}/registrations`} component={AdminSupport} />
      <Route path={`${event}/registrations/:registrationId`} component={AdminRegistration} />
      <Route path={`${event}/registrations/:registrationId/qr`} component={AdminQr} />
      <Route path={`${event}/ticket-types/new`} component={TicketTypeForm} mode="create" />
      <Route
        path={`${event}/ticket-types/:ticketKey/edit`}
        component={TicketTypeForm}
        mode="edit"
      />
      <Route default component={NotFound} />
    </Router>
  );
}

/** The whole staff area. One page per language, with its own links. */
function StaffApp(): JSX.Element {
  const home = staffHomeUrl(useLocale());
  const session = useSession();

  return (
    <LocationProvider scope={home}>
      <Loaded query={session}>
        {({ user }) =>
          user === null ? (
            <SignInNeeded />
          ) : (
            <>
              <StaffActions />
              <Screens />
            </>
          )
        }
      </Loaded>
    </LocationProvider>
  );
}

export default withI18n(StaffApp);
