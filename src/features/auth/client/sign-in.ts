import { apiClient, readApiJson } from "~/platform/client/api/client";

/** Ask for a sign-in code. The answer is the same whether or not the account exists. */
export async function sendSignInCode(email: string): Promise<void> {
  await readApiJson(await apiClient.api.auth.code.$post({ json: { email } }));
}

export async function signInWithCode(email: string, code: string): Promise<void> {
  await readApiJson(await apiClient.api.auth["sign-in"].$post({ json: { email, code } }));
}

export async function signOut(): Promise<void> {
  await readApiJson(await apiClient.api.auth["sign-out"].$post());
}
