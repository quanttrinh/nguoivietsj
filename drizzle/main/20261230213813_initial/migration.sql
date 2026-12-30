CREATE TABLE `user` (
	`id` text PRIMARY KEY,
	`name` text NOT NULL,
	`email` text NOT NULL UNIQUE,
	`role` text DEFAULT 'user' NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	CONSTRAINT "user_email" CHECK("email" = lower("email")),
	CONSTRAINT "user_role" CHECK("role" IN ('user', 'admin', 'event_staff', 'event_checkin'))
);
--> statement-breakpoint
CREATE TABLE `staff_codes` (
	`id` text PRIMARY KEY,
	`subject_id` text NOT NULL,
	`code_hash` text NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`expires_at` integer NOT NULL,
	`consumed_at` integer,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	CONSTRAINT `fk_staff_codes_subject_id_user_id_fk` FOREIGN KEY (`subject_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `staff_sessions` (
	`token_hash` text PRIMARY KEY,
	`subject_id` text NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	CONSTRAINT `fk_staff_sessions_subject_id_user_id_fk` FOREIGN KEY (`subject_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `event_slugs` (
	`slug` text PRIMARY KEY,
	`event_id` text NOT NULL,
	`is_primary` integer DEFAULT false NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	CONSTRAINT `fk_event_slugs_event_id_events_id_fk` FOREIGN KEY (`event_id`) REFERENCES `events`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `events` (
	`id` text PRIMARY KEY,
	`status` text DEFAULT 'draft' NOT NULL,
	`registration_open` integer DEFAULT false NOT NULL,
	`starts_at` integer,
	`ends_at` integer,
	`timezone` text NOT NULL,
	`default_locale` text NOT NULL,
	`title` text NOT NULL,
	`summary` text NOT NULL,
	`location` text NOT NULL,
	`payment_options` text NOT NULL,
	`notes` text NOT NULL,
	`currency` text NOT NULL,
	`max_tickets_per_registration` integer,
	`capacity` integer,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	CONSTRAINT "events_status" CHECK("status" IN ('draft', 'published', 'archived')),
	CONSTRAINT "events_dates" CHECK("ends_at" >= "starts_at"),
	CONSTRAINT "events_currency" CHECK(length("currency") = 3),
	CONSTRAINT "events_max_tickets" CHECK("max_tickets_per_registration" >= 0),
	CONSTRAINT "events_capacity" CHECK("capacity" >= 0)
);
--> statement-breakpoint
CREATE TABLE `form_versions` (
	`event_id` text NOT NULL,
	`version` integer NOT NULL,
	`status` text NOT NULL,
	`schema` text NOT NULL,
	`created_by` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`published_at` integer,
	CONSTRAINT `form_versions_pk` PRIMARY KEY(`event_id`, `version`),
	CONSTRAINT `fk_form_versions_event_id_events_id_fk` FOREIGN KEY (`event_id`) REFERENCES `events`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_form_versions_created_by_user_id_fk` FOREIGN KEY (`created_by`) REFERENCES `user`(`id`) ON DELETE SET NULL,
	CONSTRAINT "form_versions_status" CHECK("status" IN ('draft', 'published', 'archived')),
	CONSTRAINT "form_versions_version" CHECK("version" > 0)
);
--> statement-breakpoint
CREATE TABLE `ticket_types` (
	`event_id` text NOT NULL,
	`key` text NOT NULL,
	`label` text NOT NULL,
	`description` text,
	`price_minor` integer DEFAULT 0 NOT NULL,
	`min_per_registration` integer DEFAULT 0 NOT NULL,
	`max_per_registration` integer,
	`default_quantity` integer DEFAULT 0 NOT NULL,
	`capacity` integer,
	`active` integer DEFAULT true NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	CONSTRAINT `ticket_types_pk` PRIMARY KEY(`event_id`, `key`),
	CONSTRAINT `fk_ticket_types_event_id_events_id_fk` FOREIGN KEY (`event_id`) REFERENCES `events`(`id`) ON DELETE CASCADE,
	CONSTRAINT "ticket_types_price" CHECK("price_minor" >= 0),
	CONSTRAINT "ticket_types_capacity" CHECK("capacity" >= 0),
	CONSTRAINT "ticket_types_quantities" CHECK("min_per_registration" >= 0 AND "default_quantity" >= "min_per_registration" AND ("max_per_registration" IS NULL OR "default_quantity" <= "max_per_registration"))
);
--> statement-breakpoint
CREATE TABLE `payments` (
	`registration_id` text PRIMARY KEY,
	`amount_minor` integer NOT NULL,
	`currency` text NOT NULL,
	`method` text NOT NULL,
	`note` text,
	`confirmed_by` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	CONSTRAINT `fk_payments_registration_id_registrations_id_fk` FOREIGN KEY (`registration_id`) REFERENCES `registrations`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_payments_confirmed_by_user_id_fk` FOREIGN KEY (`confirmed_by`) REFERENCES `user`(`id`) ON DELETE SET NULL,
	CONSTRAINT "payments_amount" CHECK("amount_minor" >= 0),
	CONSTRAINT "payments_method" CHECK("method" IN ('cash', 'etransfer', 'other'))
);
--> statement-breakpoint
CREATE TABLE `registration_tickets` (
	`registration_id` text NOT NULL,
	`event_id` text NOT NULL,
	`ticket_type_key` text NOT NULL,
	`quantity` integer NOT NULL,
	`unit_price_minor` integer NOT NULL,
	`label` text NOT NULL,
	CONSTRAINT `registration_tickets_pk` PRIMARY KEY(`registration_id`, `ticket_type_key`),
	CONSTRAINT `fk_registration_tickets_registration_id_event_id_registrations_id_event_id_fk` FOREIGN KEY (`registration_id`,`event_id`) REFERENCES `registrations`(`id`,`event_id`) ON DELETE CASCADE,
	CONSTRAINT `fk_registration_tickets_event_id_ticket_type_key_ticket_types_event_id_key_fk` FOREIGN KEY (`event_id`,`ticket_type_key`) REFERENCES `ticket_types`(`event_id`,`key`) ON DELETE RESTRICT,
	CONSTRAINT "registration_tickets_quantity" CHECK("quantity" > 0),
	CONSTRAINT "registration_tickets_price" CHECK("unit_price_minor" >= 0)
);
--> statement-breakpoint
CREATE TABLE `registrations` (
	`id` text PRIMARY KEY,
	`event_id` text NOT NULL,
	`source` text NOT NULL,
	`locale` text NOT NULL,
	`full_name` text NOT NULL,
	`name_normalized` text NOT NULL,
	`email` text,
	`phone` text,
	`address` text,
	`confirm_by` text,
	`form_version` integer,
	`answers` text NOT NULL,
	`amount_due_minor` integer NOT NULL,
	`currency` text NOT NULL,
	`consent_at` integer,
	`checked_in_at` integer,
	`checked_in_by` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	CONSTRAINT `fk_registrations_event_id_events_id_fk` FOREIGN KEY (`event_id`) REFERENCES `events`(`id`) ON DELETE RESTRICT,
	CONSTRAINT `fk_registrations_checked_in_by_user_id_fk` FOREIGN KEY (`checked_in_by`) REFERENCES `user`(`id`) ON DELETE SET NULL,
	CONSTRAINT `fk_registrations_event_id_form_version_form_versions_event_id_version_fk` FOREIGN KEY (`event_id`,`form_version`) REFERENCES `form_versions`(`event_id`,`version`),
	CONSTRAINT "registrations_source" CHECK("source" IN ('public', 'staff')),
	CONSTRAINT "registrations_confirm_by" CHECK("confirm_by" IN ('email', 'phone', 'mail')),
	CONSTRAINT "registrations_amount_due" CHECK("amount_due_minor" >= 0),
	CONSTRAINT "registrations_public_consent" CHECK("source" = 'staff' OR "consent_at" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE `status_codes` (
	`id` text PRIMARY KEY,
	`subject_id` text NOT NULL,
	`code_hash` text NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`expires_at` integer NOT NULL,
	`consumed_at` integer,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	CONSTRAINT `fk_status_codes_subject_id_registrations_id_fk` FOREIGN KEY (`subject_id`) REFERENCES `registrations`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `status_sessions` (
	`token_hash` text PRIMARY KEY,
	`subject_id` text NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	CONSTRAINT `fk_status_sessions_subject_id_registrations_id_fk` FOREIGN KEY (`subject_id`) REFERENCES `registrations`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX `staff_codes_subject` ON `staff_codes` (`subject_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `staff_sessions_subject` ON `staff_sessions` (`subject_id`);--> statement-breakpoint
CREATE INDEX `event_slugs_event` ON `event_slugs` (`event_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `event_slugs_primary` ON `event_slugs` (`event_id`) WHERE "event_slugs"."is_primary" = 1;--> statement-breakpoint
CREATE INDEX `events_status_starts_at` ON `events` (`status`,`starts_at`,`id`);--> statement-breakpoint
CREATE INDEX `events_created_at` ON `events` (`created_at`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `form_versions_published` ON `form_versions` (`event_id`) WHERE "form_versions"."status" = 'published';--> statement-breakpoint
CREATE INDEX `registration_tickets_sold` ON `registration_tickets` (`event_id`,`ticket_type_key`,`quantity`);--> statement-breakpoint
CREATE UNIQUE INDEX `registrations_id_event` ON `registrations` (`id`,`event_id`);--> statement-breakpoint
CREATE INDEX `registrations_event_created_at` ON `registrations` (`event_id`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `registrations_checked_in` ON `registrations` (`event_id`) WHERE "registrations"."checked_in_at" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `registrations_public_email` ON `registrations` (`event_id`,`email`) WHERE "registrations"."source" = 'public' AND "registrations"."email" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `registrations_public_phone_name` ON `registrations` (`event_id`,`phone`,`name_normalized`) WHERE "registrations"."source" = 'public' AND "registrations"."phone" IS NOT NULL;--> statement-breakpoint
CREATE INDEX `status_codes_subject` ON `status_codes` (`subject_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `status_sessions_subject` ON `status_sessions` (`subject_id`);