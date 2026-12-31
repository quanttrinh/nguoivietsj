import type { ComponentChildren, JSX } from "preact";
import { useState } from "preact/hooks";

import { apiErrorMessage } from "~/platform/client/api/client";
import type { QueryState } from "~/platform/client/query/use-query";
import { useStaffT } from "~/platform/i18n/preact";
import { Notice } from "~/platform/ui/Notice";
import { text } from "~/platform/ui/recipes";

interface Props<TData> {
  query: QueryState<TData>;
  /** Wait for the first answer instead of showing saved data. For forms, which only read it once. */
  fresh?: boolean;
  children: (data: TData) => ComponentChildren;
}

/** Shows data once it arrives, and the loading and error messages until then. */
export function Loaded<TData>({ query, fresh = false, children }: Props<TData>): JSX.Element {
  const t = useStaffT();
  const { data, error, loading } = query;
  const [answered, setAnswered] = useState(!fresh);

  if (!loading && !answered) {
    setAnswered(true);
  }

  if (data !== null && (answered || !loading)) {
    return <>{children(data)}</>;
  }

  return error !== null && !loading ? (
    <Notice tone="error">{apiErrorMessage(error, t("engineAdmin.loadFailed"))}</Notice>
  ) : (
    <p class={text.muted}>{t("engineAdmin.loading")}</p>
  );
}
