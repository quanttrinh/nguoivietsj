interface HonoEnv {
  Bindings: Env;
}

/** Types the browser's API client. Global, because platform code can't import from the app. */
type ApiAppType = import("~/app").AppType;
