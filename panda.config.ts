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
    "::selection": {
      background: "color-mix(in oklab, var(--md-sys-color-primary) 20%, transparent)",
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
            400: { value: "#d9ae4a" },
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
      // Typography ramp. Each role reproduces the exact stack the app used to
      // hand-roll inside `css()`, so `prefer-text-style` keeps call sites short
      // without changing a single rendered value.
      textStyles: {
        "headline-lg": {
          value: {
            fontFamily: "display",
            fontSize: "5xl",
            lineHeight: "none",
            fontWeight: "bold",
            letterSpacing: "tight",
          },
        },
        "headline-md": {
          value: {
            fontFamily: "display",
            fontSize: "4xl",
            lineHeight: "none",
            fontWeight: "bold",
            letterSpacing: "tight",
          },
        },
        "headline-sm": {
          value: {
            fontFamily: "display",
            fontSize: "3xl",
            lineHeight: "none",
            fontWeight: "bold",
            letterSpacing: "tight",
          },
        },
        "title-lg": {
          value: {
            fontFamily: "display",
            fontSize: "xl",
            fontWeight: "bold",
            letterSpacing: "tight",
          },
        },
        "title-md": { value: { fontFamily: "display", fontSize: "xl", fontWeight: "bold" } },
        "title-sm": {
          value: {
            fontFamily: "display",
            fontSize: "lg",
            fontWeight: "bold",
            letterSpacing: "tight",
          },
        },
        "label-lg": { value: { fontFamily: "display", fontSize: "lg", fontWeight: "bold" } },
        "name-lg": { value: { fontFamily: "display", fontSize: "2xl", fontWeight: "bold" } },
        "subtitle-md": { value: { fontSize: "md", lineHeight: "snug", fontWeight: "semibold" } },
        "body-lg": { value: { fontSize: "lg", lineHeight: "relaxed" } },
        "body-md": { value: { fontSize: "sm", lineHeight: "relaxed" } },
        "body-md-strong": { value: { fontSize: "sm", fontWeight: "semibold" } },
        "body-md-medium": { value: { fontSize: "sm", fontWeight: "medium" } },
        caption: { value: { fontSize: "xs", lineHeight: "relaxed" } },
        "caption-strong": { value: { fontSize: "xs", fontWeight: "semibold" } },
        "caption-caps": {
          value: { fontSize: "xs", fontWeight: "semibold", letterSpacing: "wide" },
        },
        "label-caps": { value: { fontSize: "xs", fontWeight: "bold", letterSpacing: "widest" } },
        "label-caps-wide": { value: { fontSize: "xs", fontWeight: "bold", letterSpacing: "wide" } },
        "link-strong": { value: { fontWeight: "semibold", textDecoration: "underline" } },
        "code-md": { value: { fontFamily: "mono", fontSize: "sm" } },
        "code-sm": { value: { fontFamily: "mono", fontSize: "xs" } },
      },
    },
  },
});
