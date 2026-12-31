import type { JSX } from "preact";

import { useCan } from "~/features/auth/client/session";
import { useLocale, useStaffT } from "~/platform/i18n/preact";
import { layout, panel, text } from "~/platform/ui/recipes";

import { BLOG_EDITOR_URL, eventsUrl, usersUrl } from "./shared/routes";
import { Screen } from "./shared/Screen";

export default function StaffHome(): JSX.Element {
  const t = useStaffT();
  const locale = useLocale();
  const can = useCan();
  const cards = [
    {
      href: usersUrl(locale),
      title: t("shared.userManagement"),
      help: t("engineAdmin.manageUsersHelp"),
      allowed: can("staff"),
    },
    {
      href: eventsUrl(locale),
      title: t("shared.eventManagement"),
      help: t("engineAdmin.manageEventsHelp"),
      allowed: can("viewEvents"),
    },
    {
      href: BLOG_EDITOR_URL,
      title: t("engineAdmin.manageBlog"),
      help: t("engineAdmin.manageBlogHelp"),
      allowed: can("blog"),
      external: true,
    },
  ].filter(({ allowed }) => allowed);

  return (
    <Screen
      section="home"
      title={t("shared.administration")}
      intro={t("engineAdmin.adminHomeIntro")}
    >
      {cards.length === 0 ? <p class={text.muted}>{t("engineAdmin.noAdminSections")}</p> : null}
      <div class={layout.halves}>
        {cards.map(({ href, title, help, external = false }) => (
          <a
            key={href}
            class={panel({ link: true })}
            href={href}
            target={external ? "_blank" : undefined}
            rel={external ? "noreferrer" : undefined}
          >
            <span class={text.title}>{title}</span>
            <span class={text.muted}>{help}</span>
            <span class={text.strong}>
              {t("engineAdmin.openSection")} {external ? "↗" : "→"}
            </span>
          </a>
        ))}
      </div>
    </Screen>
  );
}
