import type { JSX } from "preact";
import { useState } from "preact/hooks";

import type { EventNoteBlock, EventNotes } from "~/features/events/domain/types";
import { defaultLocale, locales } from "~/platform/i18n";
import { useStaffT } from "~/platform/i18n/preact";
import { Panel } from "~/platform/ui/Panel";
import { layout } from "~/platform/ui/recipes";

import { NoteBlockFields } from "./NoteBlockFields";

interface NoteDraft {
  /** Follows a note when it moves, so its fields move with it. */
  id: string;
  block: EventNoteBlock;
}

export type NoteDrafts = Record<string, NoteDraft[]>;

function newDraft(block: EventNoteBlock): NoteDraft {
  return { id: crypto.randomUUID(), block };
}

export function noteDrafts(notes: EventNotes): NoteDrafts {
  return Object.fromEntries(
    locales.map((language) => [language, (notes[language] ?? []).map((block) => newDraft(block))]),
  );
}

/** The note without extra spaces, or null when it has nothing to show. */
function cleanBlock(block: EventNoteBlock): EventNoteBlock | null {
  switch (block.type) {
    case "paragraph": {
      const text = block.text.trim();

      return text === "" ? null : { type: "paragraph", text };
    }
    case "bullets": {
      const items = block.items.map((item) => item.trim()).filter((item) => item !== "");

      return items.length === 0 ? null : { type: "bullets", items };
    }
    case "link": {
      const label = block.label.trim();
      const href = block.href.trim();

      return label === "" || href === "" ? null : { type: "link", label, href };
    }
    default: {
      return block satisfies never;
    }
  }
}

export function eventNotes(drafts: NoteDrafts): EventNotes {
  return Object.fromEntries(
    Object.entries(drafts)
      .map(([language, notes]): [string, EventNoteBlock[]] => [
        language,
        notes.map(({ block }) => cleanBlock(block)).filter((block) => block !== null),
      ])
      .filter(([, blocks]) => blocks.length > 0),
  );
}

function LanguageNotes({
  notes,
  onChange,
}: {
  notes: NoteDraft[];
  onChange: (notes: NoteDraft[]) => void;
}) {
  const t = useStaffT();
  const kinds: { label: string; empty: EventNoteBlock }[] = [
    { label: t("engineAdmin.addParagraph"), empty: { type: "paragraph", text: "" } },
    { label: t("engineAdmin.addBulletList"), empty: { type: "bullets", items: [""] } },
    { label: t("engineAdmin.addLink"), empty: { type: "link", label: "", href: "" } },
  ];

  function move(note: NoteDraft, by: -1 | 1) {
    const others = notes.filter(({ id }) => id !== note.id);

    onChange(others.toSpliced(Math.max(notes.indexOf(note) + by, 0), 0, note));
  }

  return (
    <div class={layout.stack}>
      {notes.map((note) => (
        <NoteBlockFields
          key={note.id}
          block={note.block}
          onChange={(block) => {
            onChange(notes.map((other) => (other.id === note.id ? { id: note.id, block } : other)));
          }}
          onMoveUp={() => {
            move(note, -1);
          }}
          onMoveDown={() => {
            move(note, 1);
          }}
          onRemove={() => {
            onChange(notes.filter(({ id }) => id !== note.id));
          }}
        />
      ))}
      <div class={layout.row}>
        {kinds.map(({ label, empty }) => (
          <qui-button
            key={empty.type}
            variant="outlined"
            size="sm"
            onClick={() => {
              onChange([...notes, newDraft(empty)]);
            }}
          >
            {label}
          </qui-button>
        ))}
      </div>
    </div>
  );
}

/** Notes shown on the event page, in each language. */
export function NotesPanel({
  drafts,
  onChange,
}: {
  drafts: NoteDrafts;
  onChange: (drafts: NoteDrafts) => void;
}): JSX.Element {
  const t = useStaffT();
  const [tab, setTab] = useState<string>(defaultLocale);

  return (
    <Panel title={t("engineAdmin.notesSection")} description={t("engineAdmin.notesHelp")}>
      <qui-tabs
        value={tab}
        ontabchange={(event) => {
          setTab(event.detail.value ?? tab);
        }}
      >
        <qui-tab-list>
          {locales.map((language) => {
            const count = (drafts[language] ?? []).length;

            return (
              <qui-tab-trigger key={language} value={language}>
                {count > 0 ? `${language.toUpperCase()} (${count})` : language.toUpperCase()}
              </qui-tab-trigger>
            );
          })}
        </qui-tab-list>
        {locales.map((language) => (
          <qui-tab-panel key={language} value={language}>
            <LanguageNotes
              notes={drafts[language] ?? []}
              onChange={(notes) => {
                onChange({ ...drafts, [language]: notes });
              }}
            />
          </qui-tab-panel>
        ))}
      </qui-tabs>
    </Panel>
  );
}
