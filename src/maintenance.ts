export interface MaintenanceTask {
  /** Shown in logs. */
  name: string;
  run: (now: Date) => Promise<void>;
}

/** Run every task, and log the ones that fail without stopping the others. */
export async function runMaintenance(tasks: readonly MaintenanceTask[], now: Date): Promise<void> {
  await Promise.all(
    tasks.map(async ({ name, run }) => {
      try {
        await run(now);
      } catch (error) {
        console.error(`Maintenance failed: ${name}`, error);
      }
    }),
  );
}
