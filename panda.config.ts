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
    html: {
      scrollBehavior: "smooth",
    },
    body: {
      minHeight: "screen",
      background: "surface",
      WebkitFontSmoothing: "antialiased",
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
