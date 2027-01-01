import { defineConfig, type OxlintOverride } from "oxlint";

/** Where each part of the app may not import from. Imports go app → features → platform. */
const layers = {
  "src/platform": ["~/app", "~/features/**", "**/tools/**", "~/worker"],
  "src/features/auth": ["~/app", "~/features/events/**", "~/features/shell/**", "**/tools/**"],
  "src/features/blog": ["~/app", "~/features/auth/**", "~/features/events/**", "**/tools/**"],
  "src/features/shell": ["~/app", "~/features/blog/**", "~/features/events/**", "**/tools/**"],
  "src/features/events": ["~/app", "**/tools/**"],
};

const screens = ["**/ui/**", "~/features/events/{public,staff}/**"];

/** Browser code and server code can't import each other. The rest is shared, and can't import either. */
const sides = {
  "**": ["**/client/**", "**/server/**", ...screens],
  "**/{client,layouts,public,staff,ui}/**": ["**/server/**"],
  // Holds every language, so only Astro files may use it.
  "**/{client,layouts,public,staff,ui}/**/*.{ts,tsx}": ["**/server/**", "**/i18n/catalogs"],
  "**/server/**": ["**/client/**", ...screens],
};

const importRules: OxlintOverride[] = Object.entries(layers).flatMap(([folder, layer]) =>
  Object.entries(sides).map(([files, side]) => ({
    files: [`${folder}/${files}`],
    rules: {
      "typescript/no-restricted-imports": [
        "error",
        { patterns: [{ group: layer }, { group: side, allowTypeImports: true }] },
      ],
    },
  })),
);

export default defineConfig({
  options: { typeAware: true, typeCheck: true, reportUnusedDisableDirectives: "error" },
  plugins: ["import", "jsx-a11y", "node", "oxc", "promise", "react", "typescript", "unicorn"],
  jsPlugins: ["@pandacss/eslint-plugin/oxlint"],
  categories: { correctness: "error", suspicious: "error", pedantic: "error", perf: "error" },
  rules: {
    // The rest of typescript-eslint's strict preset, which oxlint files under other categories.
    "typescript/no-dynamic-delete": "error",
    "typescript/no-empty-object-type": "error",
    "typescript/no-explicit-any": "error",
    "typescript/no-invalid-void-type": "error",
    "typescript/no-namespace": "error",
    "typescript/no-non-null-assertion": "error",
    "typescript/no-require-imports": "error",
    "typescript/no-unnecessary-condition": "error",
    "typescript/prefer-literal-enum-member": "error",
    "typescript/prefer-reduce-type-parameter": "error",
    "typescript/prefer-return-this-type": "error",
    "typescript/unified-signatures": "error",
    "typescript/use-unknown-in-catch-callback-variable": "error",

    // Panda's recommended rules, then the ones that keep styles on the design system.
    "@pandacss/extraction-diagnostics": "error",
    "@pandacss/file-not-included": "error",
    "@pandacss/no-debug": "error",
    "@pandacss/no-deprecated": "error",
    "@pandacss/no-dynamic-styling": "error",
    "@pandacss/no-invalid-nesting": "error",
    "@pandacss/no-invalid-token-paths": "error",
    "@pandacss/no-unsafe-token-fn-usage": "error",
    "@pandacss/prefer-token": ["error", { allow: ["0"] }],
    "@pandacss/consistent-property-style": ["error", { style: "shorthand" }],
    "@pandacss/no-descendant-selectors": "error",
    "@pandacss/no-important": "error",
    "@pandacss/no-margin-properties": "error",
    "@pandacss/no-physical-properties": "error",
    "@pandacss/no-primitive-token": "error",
    "@pandacss/no-shorthand-longhand-mix": "error",
    "@pandacss/prefer-text-style": "error",

    // Consistent coding style across the codebase.
    "eslint/curly": ["error", "all"],
    "eslint/func-style": ["error", "declaration", { allowTypeAnnotation: true }],
    "eslint/object-shorthand": "error",
    "eslint/prefer-template": "error",
    "typescript/array-type": ["error", { default: "array" }],
    "typescript/consistent-type-definitions": ["error", "interface"],
    "typescript/consistent-type-imports": [
      "error",
      { fixStyle: "inline-type-imports", disallowTypeAnnotations: false },
    ],

    // The type-aware version replaces this one, as in the strict preset.
    "eslint/require-await": "off",
    // `consistent-return` asks for the opposite.
    "unicorn/no-useless-undefined": "off",
    "import/no-unassigned-import": ["error", { allow: ["**/define-*-controls", "@quanttrinh/**"] }],

    // Don't fit Preact, or only count lines.
    "react/react-in-jsx-scope": "off",
    "react/no-unknown-property": "off",
    "eslint/max-lines": "off",
    "eslint/max-lines-per-function": "off",
    "import/max-dependencies": "off",
    "typescript/prefer-readonly-parameter-types": "off",
    "eslint/eqeqeq": ["error", "smart"],
  },
  ignorePatterns: [".*/"],
  overrides: [
    ...importRules,
    {
      files: ["src/*.{ts,tsx}", "src/pages/**"],
      rules: {
        "typescript/no-restricted-imports": ["error", { patterns: [{ group: ["**/tools/**"] }] }],
      },
    },
    {
      files: ["tests/**"],
      rules: {
        // Tests assert response bodies, and often do one thing after another on purpose.
        "typescript/no-unsafe-type-assertion": "off",
        "eslint/no-await-in-loop": "off",
        // Miniflare makes the database, so it isn't an instance of the Workers class.
        "typescript/no-unsafe-class-instance-assignment": "off",
      },
    },
    {
      files: ["**/*.astro"],
      rules: {
        "@pandacss/extraction-diagnostics": "off",
      },
    },
  ],
});
