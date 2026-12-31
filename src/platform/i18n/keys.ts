type English = typeof import("../../../translations/en.json");

/** The shape every language must have. A missing translation is a type error. */
export type Catalog = Omit<English, "default">;

type KeysIn<Values, Text> = {
  [Name in keyof Values & string]: Values[Name] extends Text
    ? Name
    : Values[Name] extends string | readonly string[]
      ? never
      : `${Name}.${KeysIn<Values[Name], Text>}`;
}[keyof Values & string];

type PageCatalog = Omit<Catalog, `${string}ApiMessages`>;
type PublicCatalog = Pick<
  Catalog,
  "engineEvents" | "engineRegistration" | "engineRegistrationStatus" | "shared"
>;

export type TranslationKey = KeysIn<PageCatalog, string>;
export type TranslationListKey = KeysIn<PageCatalog, readonly string[]>;
/** Keys sent with public pages. The rest are only there for Astro files and staff. */
export type PublicKey = KeysIn<PublicCatalog, string>;
