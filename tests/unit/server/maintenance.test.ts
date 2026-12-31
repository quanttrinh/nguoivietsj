import { expect, test, vi } from "vitest";

import { runMaintenance } from "../../../src/maintenance";

test("one failing task is logged and doesn't stop the others", async () => {
  const log = vi.spyOn(console, "error").mockReturnValue();
  const now = new Date("2026-11-17T00:00:00.000Z");
  const failure = new Error("boom");
  const last = vi.fn<(now: Date) => Promise<void>>().mockResolvedValue();

  await runMaintenance(
    [
      { name: "failing", run: () => Promise.reject(failure) },
      { name: "last", run: last },
    ],
    now,
  );

  expect(last).toHaveBeenCalledWith(now);
  expect(log).toHaveBeenCalledWith("Maintenance failed: failing", failure);
});
