import type { JSX } from "preact";
import { lazy, LocationProvider, Route, Router } from "preact-iso";
import { useState } from "preact/hooks";
import { hstack } from "styled-system/patterns";

import { useSession } from "~/features/auth/client/session";
import { signOut } from "~/features/auth/client/sign-in";
import { apiErrorMessage } from "~/platform/client/api/client";
import { revalidateKeys } from "~/platform/client/query/client";
import { useLocale, useStaffT, withI18n } from "~/platform/i18n/preact";
import { Notice } from "~/platform/ui/Notice";
import { PageHeader } from "~/platform/ui/PageHeader";
import { layout } from "~/platform/ui/recipes";

import { Loaded } from "./shared/Loaded";
import { staffHomeUrl } from "./shared/routes";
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
  actions: hstack({ gap: "2", justifyContent: "flex-end", _print: { display: "none" } }),
};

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
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function leave() {
    setPending(true);
    setError(null);

    try {
      await signOut();
      globalThis.location.assign(`/${locale}/login`);
    } catch (error_) {
      setError(apiErrorMessage(error_, t("engineAdmin.actionFailed")));
      setPending(false);
    }
  }

  return (
    <>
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
      {error === null ? null : <Notice tone="error">{error}</Notice>}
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
