import { registerHooks } from "node:module";

const SRC = new URL("../src/", import.meta.url).href;

/** Let Node import the app's code, which uses `~/` and leaves out file extensions. */
registerHooks({
  resolve(specifier, context, nextResolve) {
    const target = specifier.replace(/^~\//u, SRC);

    for (const ending of [".ts", "/index.ts"]) {
      if (/^(?:\.|file:)/u.test(target)) {
        try {
          return nextResolve(target + ending, context);
        } catch {
          // Not this one, so try the next.
        }
      }
    }

    return nextResolve(target, context);
  },
});
