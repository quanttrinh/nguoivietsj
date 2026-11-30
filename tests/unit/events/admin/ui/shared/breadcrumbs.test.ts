// @boundary shared
import { describe, expect, test } from "vitest";

import {
  buildAdminBreadcrumbs,
  subpageLabel,
} from "~/features/events/admin/ui/shared/admin-breadcrumbs";

import { identityTranslator } from "../../../../helpers/translator";

const t = identityTranslator();

function crumbs(pathname: string, search = "") {
  return buildAdminBreadcrumbs({
    locale: "en",
    pathname,
    search,
    eventTitle: null,
    t,
  });
}

describe("admin breadcrumbs", () => {
  test("returns nothing outside the admin locale tree", () => {
    expect(crumbs("/fr/events")).toEqual([]);
    expect(crumbs("/en/events")).toEqual([]);
  });

  test("builds the admin root and user breadcrumb", () => {
    expect(crumbs("/en/admin")).toEqual([{ label: "shared.administration", current: true }]);
    expect(crumbs("/en/admin/users")).toEqual([
      { label: "shared.administration", href: "/en/admin" },
      { label: "shared.userManagement", current: true },
    ]);
  });

  test("builds event catalog and new-event breadcrumbs", () => {
    expect(crumbs("/en/admin/events")).toEqual([
      { label: "shared.administration", href: "/en/admin" },
      { label: "shared.eventManagement", current: true },
    ]);
    const created = crumbs("/en/admin/events/new");
    expect(created.at(-1)).toEqual({ label: "shared.newEvent", current: true });
  });

  test("builds event subpages including ticket-type edit/new", () => {
    const query = "?event=evt_1";
    const activity = crumbs("/en/admin/events/view/activity", query);
    expect(activity).toHaveLength(4);
    expect(activity[2]?.href).toBe("/en/admin/events/view?event=evt_1");
    expect(activity.at(-1)).toEqual({ label: "breadcrumb.activity", current: true });

    expect(crumbs("/en/admin/events/view/ticket-type/edit", query).at(-1)).toEqual({
      label: "breadcrumb.ticket-type.edit",
      current: true,
    });
    expect(crumbs("/en/admin/events/view/ticket-type/new", query).at(-1)).toEqual({
      label: "breadcrumb.ticket-type.new",
      current: true,
    });
  });

  test("falls back to the raw subpage name", () => {
    expect(subpageLabel("unknown", t)).toBe("unknown");
  });
});
