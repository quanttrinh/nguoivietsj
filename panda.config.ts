import { defineConfig } from "@pandacss/dev";

export default defineConfig({
  designSystem: "@quanttrinh/qui",
  include: ["./src/**/*.{astro,ts,tsx}"],
  exclude: [],
  outdir: "styled-system",
  optimize: {
    treeshakeDesignSystem: true,
    removeUnusedTokens: true,
    removeUnusedKeyframes: true,
  },
  globalCss: {
    // Brand colours. `html:root` outranks the `:root` colours qui derives from the seed.
    "html:root": {
      colorScheme: "light",
      "--qui-seed": "#b63817",
      "--md-sys-color-primary": "#b63817",
      "--md-sys-color-on-primary": "#ffffff",
      "--md-sys-color-primary-container": "#ffe3d8",
      "--md-sys-color-on-primary-container": "#5c1d10",
      "--md-sys-color-secondary": "#87641a",
      "--md-sys-color-on-secondary": "#ffffff",
      "--md-sys-color-secondary-container": "#fbf0d4",
      "--md-sys-color-on-secondary-container": "#5c1d10",
      "--md-sys-color-tertiary": "#2f6b49",
      "--md-sys-color-on-tertiary": "#ffffff",
      "--md-sys-color-tertiary-container": "#d8ecdf",
      "--md-sys-color-on-tertiary-container": "#1c3a29",
      "--md-sys-color-surface": "#fffaf3",
      "--md-sys-color-on-surface": "#1c1917",
      "--md-sys-color-surface-variant": "#f5eee6",
      "--md-sys-color-on-surface-variant": "#57534e",
      "--md-sys-color-outline": "#8a817a",
      "--md-sys-color-outline-variant": "#e6dace",
      "--md-sys-color-surface-container-lowest": "#ffffff",
      "--md-sys-color-surface-container-low": "#fff8f0",
      "--md-sys-color-surface-container": "#fdf3e9",
      "--md-sys-color-surface-container-high": "#f8ece0",
      "--md-sys-color-surface-container-highest": "#f3e5d8",
    },
    html: {
      scrollBehavior: "smooth",
    },
    body: {
      minHeight: "screen",
      background: "surface",
      WebkitFontSmoothing: "antialiased",
    },
    "::selection": {
      backgroundColor: "primaryContainer",
      color: "onPrimaryContainer",
    },
    "input, textarea": {
      caretColor: "primary",
    },
    // Layout styles set their own display, which would otherwise show hidden elements.
    "[hidden]": {
      display: "none !important",
    },
    // Blog posts come from Markdown, so their elements can't have classes.
    ".prose": {
      textStyle: "lead",
      color: "onSurface",
      display: "grid",
      gap: "4",
      "& :is(h2, h3)": { textStyle: "heading", paddingBlockStart: "4" },
      "& h3": { textStyle: "title" },
      "& a": { color: "primary", textDecoration: "underline" },
      "& :is(ul, ol)": { display: "grid", gap: "2", paddingInlineStart: "6" },
      "& ul": { listStyleType: "disc" },
      "& ol": { listStyleType: "decimal" },
      "& blockquote": {
        borderInlineStartWidth: "thick",
        borderColor: "outlineVariant",
        paddingInlineStart: "4",
      },
      "& img": { w: "full", h: "auto", rounded: "xl" },
    },
    "@media (prefers-reduced-motion: reduce)": {
      html: {
        scrollBehavior: "auto",
      },
    },
  },
  theme: {
    extend: {
      tokens: {
        borderWidths: {
          thin: { value: "1px" },
          thick: { value: "2px" },
        },
        sizes: {
          screen: { value: "100dvh" },
        },
        colors: {
          gold: {
            100: { value: "#fbecc4" },
            400: { value: "#d9ae4a" },
            900: { value: "#3f2e05" },
          },
          harbour: {
            800: { value: "#1f3a4d" },
          },
        },
        fonts: {
          display: {
            value: "var(--font-literata), Georgia, serif",
          },
        },
      },
      // The only text sizes in the app. The first three use the serif.
      textStyles: {
        display: {
          value: {
            fontFamily: "display",
            fontSize: { base: "4xl", md: "5xl" },
            lineHeight: "tight",
            fontWeight: "bold",
            letterSpacing: "tight",
          },
        },
        heading: {
          value: {
            fontFamily: "display",
            fontSize: { base: "2xl", md: "3xl" },
            lineHeight: "tight",
            fontWeight: "bold",
            letterSpacing: "tight",
          },
        },
        title: {
          value: { fontFamily: "display", fontSize: "xl", lineHeight: "snug", fontWeight: "bold" },
        },
        subtitle: { value: { fontSize: "md", lineHeight: "snug", fontWeight: "semibold" } },
        lead: { value: { fontSize: "lg", lineHeight: "relaxed" } },
        body: { value: { fontSize: "sm", lineHeight: "relaxed" } },
        bodyStrong: { value: { fontSize: "sm", lineHeight: "relaxed", fontWeight: "semibold" } },
        caption: { value: { fontSize: "xs", lineHeight: "relaxed" } },
        captionStrong: { value: { fontSize: "xs", lineHeight: "relaxed", fontWeight: "semibold" } },
        code: { value: { fontFamily: "mono", fontSize: "xs", lineHeight: "relaxed" } },
      },
    },
  },
});
