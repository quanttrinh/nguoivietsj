DROP INDEX `registrations_payment_due`;--> statement-breakpoint
CREATE INDEX `registrations_payment_due` ON `registrations` (`payment_due_at`) WHERE "registrations"."payment_due_at" IS NOT NULL AND "registrations"."paid_minor" = 0 AND "registrations"."cancelled_at" IS NULL;--> statement-breakpoint
ALTER TABLE `registrations` DROP COLUMN `payment_reported_at`;