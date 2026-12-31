import type { UserRole } from "~/features/auth/roles";
import type { PaymentFilter } from "~/features/events/domain/constants";
import { asPublicForm } from "~/features/events/ui/public-form";
import {
  apiClient,
  readApiData,
  readApiJson,
  requirePagination,
} from "~/platform/client/api/client";
import { revalidateKeys } from "~/platform/client/query/client";
import { queryStore } from "~/platform/client/query/registry";

export type AdminPaymentFilter = "" | PaymentFilter;
export type AdminCheckinFilter = "" | "checked_in" | "not_checked_in";

export interface AdminSupportFilters {
  query: string;
  payment: AdminPaymentFilter;
  checkin: AdminCheckinFilter;
  before: string;
  after: string;
}

type AdminUserSearchField = "email" | "name";

export interface AdminUsersFilters {
  query: string;
  field: AdminUserSearchField;
  role: "" | UserRole;
  page: number;
}

const getEvents = apiClient.api.admin.events.$get;
const getEvent = apiClient.api.admin.events[":eventId"].$get;
const getEventTitle = apiClient.api.admin.events[":eventId"].title.$get;
const getOverview = apiClient.api.admin.events[":eventId"].overview.$get;
const getCheckIns = apiClient.api.admin.events[":eventId"]["check-ins"].$get;
const getPreview = apiClient.api.admin.events[":eventId"].preview.$get;
const getActivity = apiClient.api.admin.events[":eventId"].activity.$get;
const getMessages = apiClient.api.admin.events[":eventId"].messages.$get;
const getSupport = apiClient.api.admin.events[":eventId"].support.$get;
const getFormVersions = apiClient.api.admin.events[":eventId"]["form-versions"].$get;
const getRegistration =
  apiClient.api.admin.events[":eventId"].registrations[":registrationId"].$get;
const getRegistrationQr =
  apiClient.api.admin.events[":eventId"].registrations[":registrationId"].qr.$get;
const getUsers = apiClient.api.admin.users.$get;

/** Everything the staff screens load. Keys hold the event ID, so `refreshEvent` finds them. */
export const staffQueries = {
  events: (page: number) =>
    queryStore(`events:${page}`, async () => {
      const { data, meta } = await readApiJson(await getEvents({ query: { page: String(page) } }));
      return { ...data, ...requirePagination(meta) };
    }),

  eventTitle: (eventId: string) =>
    queryStore(`event-title:${eventId}`, async () =>
      readApiData(await getEventTitle({ param: { eventId } })),
    ),

  event: (eventId: string) =>
    queryStore(`event:${eventId}`, async () => readApiData(await getEvent({ param: { eventId } }))),

  overview: (eventId: string) =>
    queryStore(`overview:${eventId}`, async () =>
      readApiData(await getOverview({ param: { eventId } })),
    ),

  /** People matching the search, or the last ones checked in. */
  checkIns: (eventId: string, query: string) =>
    queryStore(`check-ins:${eventId}:${query}`, async () =>
      readApiData(
        await getCheckIns({ param: { eventId }, query: query === "" ? {} : { q: query } }),
      ),
    ),

  preview: (eventId: string, locale: string, version: string | undefined) =>
    queryStore(`preview:${eventId}:${locale}:${version ?? "published"}`, async () => {
      const { form } = await readApiData(
        await getPreview({
          param: { eventId },
          query: { locale, ...(version === undefined ? {} : { version }) },
        }),
      );
      return asPublicForm(form);
    }),

  activity: (eventId: string) =>
    queryStore(`activity:${eventId}`, async () =>
      readApiData(await getActivity({ param: { eventId } })),
    ),

  messages: (eventId: string) =>
    queryStore(`messages:${eventId}`, async () =>
      readApiData(await getMessages({ param: { eventId } })),
    ),

  registration: (eventId: string, registrationId: string) =>
    queryStore(`registration:${eventId}:${registrationId}`, async () =>
      readApiData(await getRegistration({ param: { eventId, registrationId } })),
    ),

  /** Keeps `meta`, which has the links to the other pages. */
  support: (eventId: string, { query: q, ...filters }: AdminSupportFilters) =>
    queryStore(`support:${eventId}:${JSON.stringify([q, filters])}`, async () =>
      readApiJson(
        await getSupport({
          param: { eventId },
          query: {
            q,
            ...(filters.payment === "" ? {} : { payment: filters.payment }),
            ...(filters.checkin === "" ? {} : { checkin: filters.checkin }),
            ...(filters.before === "" ? {} : { before: filters.before }),
            ...(filters.after === "" ? {} : { after: filters.after }),
          },
        }),
      ),
    ),

  formVersions: (eventId: string) =>
    queryStore(`form-versions:${eventId}`, async () =>
      readApiData(await getFormVersions({ param: { eventId } })),
    ),

  users: ({ field, page, query: q, role }: AdminUsersFilters) =>
    queryStore(`users:${page}:${field}:${role}:${q}`, async () => {
      const { data, meta } = await readApiJson(
        await getUsers({
          query: {
            page: String(page),
            ...(q === "" ? {} : { q, field }),
            ...(role === "" ? {} : { role }),
          },
        }),
      );
      return { ...data, ...requirePagination(meta) };
    }),

  registrationQr: (eventId: string, registrationId: string) =>
    queryStore(`qr:${eventId}:${registrationId}`, async () =>
      readApiData(await getRegistrationQr({ param: { eventId, registrationId } })),
    ),
};

/** Load everything about an event again after a change to it. What is on screen stays until then. */
export function refreshEvent(eventId: string): void {
  revalidateKeys((key) => key.startsWith("events:") || key.split(":").includes(eventId));
}

export function refreshUsers(): void {
  revalidateKeys((key) => key.startsWith("users:"));
}
