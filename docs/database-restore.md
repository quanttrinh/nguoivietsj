# Restoring the database

D1 keeps a history of every change for [7 days on the free plan](https://developers.cloudflare.com/d1/reference/time-travel/). A restore replaces the whole database, so anything saved after the restore point is lost, including registrations.

1. Find the restore point. Each deploy writes a bookmark to its log in the private R2 bucket, under `logs/deploy-<environment>-<run ID>-<attempt>.log`. You can also use a time.
2. Get the database ID:

   ```sh
   doppler run --config infra -- tofu -chdir=infra/cloudflare output d1_database_ids
   ```

3. Restore it, with `--bookmark` or `--timestamp`:

   ```sh
   doppler run --config infra -- aube exec cf d1 time-travel restore <database-id> --bookmark <bookmark>
   doppler run --config infra -- aube exec cf d1 time-travel restore <database-id> --timestamp "2027-01-15T14:00:00-04:00"
   ```

4. Keep the bookmark it prints. Restoring to that one undoes the restore.
5. If a migration caused the problem, deploy the earlier version of the code too. The newer code expects the newer tables.
