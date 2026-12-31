import { defineCustomElement as defineOtpInput } from "@quanttrinh/qui/qui-otp-input";
import type { ComponentChildren, JSX } from "preact";
import { useState } from "preact/hooks";

import { withI18n } from "~/platform/i18n/preact";
import { DataTable } from "~/platform/ui/DataTable";
import { Detail, DetailList } from "~/platform/ui/DetailList";
import { Notice } from "~/platform/ui/Notice";
import { PageHeader } from "~/platform/ui/PageHeader";
import { Pager } from "~/platform/ui/Pager";
import { Panel } from "~/platform/ui/Panel";
import { badge, layout, panel, text } from "~/platform/ui/recipes";
import { useConfirm } from "~/platform/ui/use-confirm";
import "~/platform/ui/define-date-controls";
import "~/platform/ui/define-form-controls";

defineOtpInput();

const TONES = ["info", "success", "warning", "error"] as const;
const BADGES = ["neutral", "accent", "success"] as const;
const VARIANTS = ["filled", "outlined", "text"] as const;
const OPTIONS = ["Phở", "Bánh mì", "Bún chả"].map((label) => ({
  value: label,
  label,
  disabled: false,
}));
const PEOPLE = [
  { name: "Nguyễn Thị Ánh", tickets: 2 },
  { name: "Trần Đức Bảo", tickets: 1 },
];

const STATES = [
  { name: "Normal", state: {} },
  { name: "Required", state: { required: true } },
  { name: "Error", state: { invalid: true } },
  { name: "Read only", state: { readOnly: true } },
  { name: "Disabled", state: { disabled: true } },
];

const CONTROLS: { name: string; control: () => JSX.Element }[] = [
  { name: "Text", control: () => <qui-input defaultValue="Nguyễn Thị Ánh" /> },
  { name: "Long text", control: () => <qui-textarea defaultValue="Two lines of text" rows={2} /> },
  { name: "Number", control: () => <qui-number-input defaultValue="2" min={0} /> },
  { name: "Choice", control: () => <qui-select items={OPTIONS} defaultValue={["Phở"]} /> },
  { name: "Date", control: () => <qui-date-picker defaultValue="2027-07-17" /> },
  { name: "Time", control: () => <qui-time-picker defaultValue="16:30" /> },
  { name: "Code", control: () => <qui-otp-input defaultValue="123456" /> },
  { name: "Checkbox", control: () => <qui-checkbox defaultChecked>I can volunteer</qui-checkbox> },
];

function Controls({ control }: { control: () => JSX.Element }): ComponentChildren {
  return STATES.map(({ name, state }) => (
    <qui-field key={name} {...state}>
      <qui-field-label>
        {name}
        <qui-field-required-indicator />
      </qui-field-label>
      {control()}
      <qui-field-helper-text>Help text</qui-field-helper-text>
      <qui-field-error-text>Something is wrong</qui-field-error-text>
    </qui-field>
  ));
}

/** Every shared component and state, to check changes by eye. Only served in development. */
function Components(): JSX.Element {
  const [dialog, confirm] = useConfirm();
  const [answer, setAnswer] = useState("");
  const [page, setPage] = useState(1);

  async function ask() {
    const confirmed = await confirm({ title: "Cancel registration", message: "Are you sure?" });
    setAnswer(confirmed ? "Confirmed" : "Not confirmed");
  }

  return (
    <div class={layout.page}>
      <PageHeader title="Components" intro="Every shared component and state.">
        <a class={text.link} href="#main">
          Link
        </a>
      </PageHeader>

      <Panel title="Text">
        <p class={text.display}>Display: Chào mừng</p>
        <p class={text.heading}>Heading: Đăng ký</p>
        <p class={text.title}>Title: Sự kiện</p>
        <p class={text.subtitle}>Subtitle: Người tham dự</p>
        <p class={text.intro}>Intro: Dã ngoại mùa hè</p>
        <p class={text.body}>Body</p>
        <p class={text.strong}>Strong</p>
        <p class={text.muted}>Muted</p>
        <p class={text.caption}>Caption</p>
        <code class={text.code}>Code</code>
      </Panel>

      <Panel title="Buttons">
        {VARIANTS.map((variant) => (
          <div key={variant} class={layout.row}>
            <qui-button variant={variant}>{variant}</qui-button>
            <qui-button variant={variant} size="sm">
              small
            </qui-button>
            <qui-button variant={variant} disabled>
              disabled
            </qui-button>
            <qui-button variant={variant} href="#main">
              link
            </qui-button>
          </div>
        ))}
      </Panel>

      <Panel title="Badges and notices" count={BADGES.length + TONES.length}>
        <div class={layout.row}>
          {BADGES.map((tone) => (
            <span key={tone} class={badge({ tone })}>
              {tone}
            </span>
          ))}
        </div>
        {TONES.map((tone) => (
          <Notice key={tone} tone={tone}>
            {tone}
          </Notice>
        ))}
      </Panel>

      {CONTROLS.map(({ name, control }) => (
        <Panel key={name} title={name}>
          <div class={layout.halves}>
            <Controls control={control} />
          </div>
        </Panel>
      ))}

      <Panel title="Table, pages and details" description="The table becomes cards on a phone.">
        <DataTable
          columns={[
            { label: "Name", render: ({ name }) => name },
            { label: "Tickets", render: ({ tickets }) => tickets },
          ]}
          rows={PEOPLE}
          rowKey={({ name }) => name}
        />
        <Pager page={page} totalPages={3} disabled={false} onChange={setPage} />
        <DetailList>
          <Detail term="Name">Nguyễn Thị Ánh</Detail>
          <Detail term="Tickets">2</Detail>
        </DetailList>
      </Panel>

      <Panel title="Dialog">
        <div class={layout.row}>
          <qui-button
            variant="outlined"
            onClick={() => {
              void ask();
            }}
          >
            Open
          </qui-button>
          <span class={text.muted}>{answer}</span>
        </div>
        {dialog}
      </Panel>

      <a class={panel({ link: true })} href="#main">
        Panel that is a link
      </a>
    </div>
  );
}

export default withI18n(Components);
