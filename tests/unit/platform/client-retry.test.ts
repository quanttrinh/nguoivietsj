import { describe, expect, test, vi } from "vitest";

import { retryIdempotent } from "~/platform/client/api/client";

describe("retryIdempotent", () => {
  test("succeeds on the first try without retrying", async () => {
    const send = vi.fn(() => Promise.resolve({ status: 201 }));
    const result = await retryIdempotent(send, "key-1");

    expect(result.status).toBe(201);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith({ "idempotency-key": "key-1" });
  });

  test("retries once with the same key on network error or 503", async () => {
    const onNetwork = vi
      .fn<(_headers: Record<string, string>) => Promise<{ status: number }>>()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce({ status: 201 });

    expect(await retryIdempotent(onNetwork, "key-net")).toEqual({ status: 201 });
    expect(onNetwork).toHaveBeenCalledTimes(2);
    expect(onNetwork).toHaveBeenNthCalledWith(1, { "idempotency-key": "key-net" });
    expect(onNetwork).toHaveBeenNthCalledWith(2, { "idempotency-key": "key-net" });

    const onGateway = vi
      .fn<(_headers: Record<string, string>) => Promise<{ status: number }>>()
      .mockResolvedValueOnce({ status: 503 })
      .mockResolvedValueOnce({ status: 200 });

    expect(await retryIdempotent(onGateway, "key-503")).toEqual({ status: 200 });
    expect(onGateway).toHaveBeenCalledTimes(2);
  });

  test.for([400, 409, 500])("does not retry HTTP %i", async (status) => {
    const send = vi.fn(() => Promise.resolve({ status }));

    expect(await retryIdempotent(send, `key-${status}`)).toEqual({ status });
    expect(send).toHaveBeenCalledTimes(1);
  });
});
