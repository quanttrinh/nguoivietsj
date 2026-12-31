import type { Access } from "~/features/auth/permissions";
import { apiClient, readApiJson, setUnauthorizedHandler } from "~/platform/client/api/client";
import { revalidateKeys } from "~/platform/client/query/client";
import { queryStore } from "~/platform/client/query/registry";
import { useQuery, type QueryState } from "~/platform/client/query/use-query";

const SESSION_KEY = "session";

async function loadSession() {
  const { data } = await readApiJson(await apiClient.api.auth.session.$get());
  return data;
}

/** Who is signed in. `user` is null when nobody is. */
export function useSession(): QueryState<Awaited<ReturnType<typeof loadSession>>> {
  return useQuery(queryStore(SESSION_KEY, loadSession));
}

/** Tells which buttons and links to show. The server checks every request itself. */
export function useCan(): (access: Access) => boolean {
  const allowed = useSession().data?.user?.allowed;

  return (access) => allowed?.includes(access) ?? false;
}

// A request refused for lack of a session means it ended, so check again.
setUnauthorizedHandler(() => {
  revalidateKeys(SESSION_KEY);
});
