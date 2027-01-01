CREATE TABLE `staff_audit_log` (
	`id` text PRIMARY KEY,
	`actor_id` text,
	`target_id` text,
	`action` text NOT NULL,
	`details` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	CONSTRAINT `fk_staff_audit_log_actor_id_user_id_fk` FOREIGN KEY (`actor_id`) REFERENCES `user`(`id`) ON DELETE SET NULL,
	CONSTRAINT `fk_staff_audit_log_target_id_user_id_fk` FOREIGN KEY (`target_id`) REFERENCES `user`(`id`) ON DELETE SET NULL,
	CONSTRAINT "staff_audit_log_action" CHECK("action" IN ('staff_created', 'staff_permissions_changed', 'staff_removed'))
);
--> statement-breakpoint
CREATE INDEX `staff_audit_log_target` ON `staff_audit_log` (`target_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `staff_audit_log_created_at` ON `staff_audit_log` (`created_at`);