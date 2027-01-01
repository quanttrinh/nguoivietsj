import { css, cva } from "styled-system/css";
import { grid, vstack, wrap } from "styled-system/patterns";

/** White surface for one topic. */
export const panel = cva({
  base: {
    display: "grid",
    gridTemplateColumns: "minmax(0, 1fr)",
    alignContent: "start",
    gap: "4",
    w: "full",
    borderWidth: "thin",
    borderStyle: "solid",
    borderColor: "outlineVariant",
    bgColor: "surfaceContainerLowest",
  },
  variants: {
    size: {
      sm: { rounded: "lg", p: "4" },
      md: { rounded: "2xl", p: { base: "5", md: "6" } },
      lg: { rounded: "2xl", p: { base: "5", md: "8" } },
    },
    width: {
      full: {},
      narrow: { maxW: "2xl" },
    },
    /** For a panel that is one large link. */
    link: {
      true: {
        color: "inherit",
        textDecoration: "none",
        _hover: { borderColor: "primary", bgColor: "surfaceContainerLow" },
        _focusVisible: {
          ringWidth: "thick",
          outlineStyle: "solid",
          ringColor: "primary",
          ringOffset: "1",
        },
      },
    },
  },
  defaultVariants: { size: "md", width: "full" },
});

/** Message about something that happened, or that needs attention. */
export const notice = cva({
  base: {
    textStyle: "body",
    rounded: "lg",
    borderWidth: "thin",
    borderStyle: "solid",
    px: "4",
    py: "3",
    _focusVisible: {
      ringWidth: "thick",
      outlineStyle: "solid",
      ringColor: "primary",
      ringOffset: "0.5",
    },
  },
  variants: {
    tone: {
      info: {
        borderColor: "outlineVariant",
        bgColor: "surfaceContainerHigh",
        color: "onSurface",
      },
      success: {
        borderColor: "tertiary",
        bgColor: "tertiaryContainer",
        color: "onTertiaryContainer",
      },
      warning: { borderColor: "gold.400", bgColor: "gold.100", color: "gold.900" },
      error: { borderColor: "error", bgColor: "errorContainer", color: "onErrorContainer" },
    },
  },
  defaultVariants: { tone: "info" },
});

/** Short status label. */
export const badge = cva({
  base: {
    textStyle: "captionStrong",
    display: "inline-flex",
    w: "fit",
    rounded: "full",
    px: "2.5",
    py: "0.5",
  },
  variants: {
    tone: {
      neutral: { bgColor: "surfaceContainerHigh", color: "onSurfaceVariant" },
      accent: { bgColor: "primaryContainer", color: "onPrimaryContainer" },
      success: { bgColor: "tertiaryContainer", color: "onTertiaryContainer" },
      warning: { bgColor: "gold.100", color: "gold.900" },
      error: { bgColor: "errorContainer", color: "onErrorContainer" },
    },
  },
  defaultVariants: { tone: "neutral" },
});

export const text = {
  display: css({ textStyle: "display", color: "onSurface" }),
  heading: css({ textStyle: "heading", color: "onSurface" }),
  title: css({ textStyle: "title", color: "onSurface" }),
  subtitle: css({ textStyle: "subtitle", color: "onSurface" }),
  intro: css({ textStyle: "lead", maxW: "2xl", color: "onSurfaceVariant" }),
  body: css({ textStyle: "body", color: "onSurface" }),
  multiline: css({ textStyle: "body", color: "onSurface", whiteSpace: "pre-line" }),
  strong: css({ textStyle: "bodyStrong", color: "onSurface" }),
  muted: css({ textStyle: "body", color: "onSurfaceVariant" }),
  caption: css({ textStyle: "caption", color: "onSurfaceVariant" }),
  code: css({ textStyle: "code", wordBreak: "break-word" }),
  tabular: css({ fontVariantNumeric: "tabular-nums" }),
  link: css({
    color: "primary",
    textDecoration: "underline",
    textUnderlineOffset: "0.5",
    cursor: "pointer",
  }),
};

export const layout = {
  page: vstack({
    alignItems: "stretch",
    gap: "6",
    paddingBlockStart: { base: "2", md: "3" },
  }),
  /** Centred message that takes the place of a page. */
  guard: vstack({
    alignItems: "center",
    gap: "4",
    paddingBlockEnd: "16",
    textAlign: "center",
  }),
  stack: vstack({ alignItems: "stretch", gap: "4" }),
  tight: vstack({ alignItems: "stretch", gap: "2" }),
  row: wrap({ alignItems: "center", gap: "3" }),
  between: wrap({ alignItems: "center", justifyContent: "space-between", gap: "3" }),
  /** One column on phones, two from tablets up. */
  halves: grid({ gap: "4", gridTemplateColumns: { base: "1fr", md: "repeat(2, minmax(0, 1fr))" } }),
  /** Form fields, side by side when the form is wide enough. */
  fields: grid({ gap: "5", gridTemplateColumns: { base: "1fr", sm: "repeat(2, minmax(0, 1fr))" } }),
  /** A fieldset that groups fields. */
  group: css({ display: "grid", gap: "3", minW: "0", border: "0", p: "0" }),
  full: css({ gridColumn: "1 / -1" }),
  /** A field with a button after it. */
  withAction: grid({
    gap: "3",
    gridTemplateColumns: "minmax(0, 1fr) auto",
    alignItems: "end",
  }),
  /** Search field, two choices and the buttons. */
  filters: grid({
    gap: "3",
    gridTemplateColumns: { base: "1fr", md: "minmax(0, 2fr) 1fr 1fr auto" },
    alignItems: "end",
  }),
};
