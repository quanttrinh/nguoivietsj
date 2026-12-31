// @boundary client
import type { JSX } from "preact";
import { useEffect, useState } from "preact/hooks";

import { getSharedSession } from "~/features/auth/client/session";
import { can } from "~/features/auth/permissions";
import { layout, panel, text } from "~/platform/ui/recipes";
import { isRecord } from "~/platform/utils/records";

interface AdminHomeCard {
  href: string;
  title: string;
  help: string;
  action: string;
  permission: "users" | "events";
}

function readRole(user: unknown) {
  if (!isRecord(user) || typeof user.role !== "string") {
    return null;
  }

  return user.role;
}

export default function AdminHomeCards({
  cards: allCards,
  empty,
}: {
  cards: AdminHomeCard[];
  empty: string;
}): JSX.Element | null {
  const [role, setRole] = useState<string | null | undefined>();

  useEffect(() => {
    let cancelled = false;

    async function loadRole(): Promise<void> {
      try {
        const result = await getSharedSession();

        if (!cancelled) {
          setRole(readRole(result.data?.user));
        }
      } catch {
        if (!cancelled) {
          setRole(null);
        }
      }
    }

    void loadRole();

    return () => {
      cancelled = true;
    };
  }, []);

  if (role === undefined) {
    return null;
  }

  const cards = allCards.filter((card) =>
    card.permission === "users" ? can(role, "user:manage") : can(role, "event:list"),
  );

  if (cards.length === 0) {
    return <p class={text.muted}>{empty}</p>;
  }

  return (
    <div class={layout.halves}>
      {cards.map((card) => (
        <a key={card.href} class={panel({ link: true })} href={card.href}>
          <span class={text.title}>{card.title}</span>
          <span class={text.muted}>{card.help}</span>
          <span class={text.strong}>{card.action} →</span>
        </a>
      ))}
    </div>
  );
}
