-- Reject public registrations that don't fit. Staff may go over the limits.
CREATE TRIGGER `registration_tickets_capacity`
BEFORE INSERT ON `registration_tickets`
WHEN (SELECT `source` FROM `registrations` WHERE `id` = NEW.`registration_id`) = 'public'
BEGIN
  SELECT RAISE(ABORT, 'ticket_type_capacity_reached') FROM `ticket_types`
  WHERE `event_id` = NEW.`event_id` AND `key` = NEW.`ticket_type_key` AND `sold` + NEW.`quantity` > `capacity`;
  SELECT RAISE(ABORT, 'event_capacity_reached') FROM `events`
  WHERE `id` = NEW.`event_id` AND NEW.`quantity` + (SELECT sum(`sold`) FROM `ticket_types` WHERE `event_id` = NEW.`event_id`) > `capacity`;
END;
--> statement-breakpoint
CREATE TRIGGER `registration_tickets_sold`
AFTER INSERT ON `registration_tickets`
BEGIN
  UPDATE `ticket_types` SET `sold` = `sold` + NEW.`quantity`
  WHERE `event_id` = NEW.`event_id` AND `key` = NEW.`ticket_type_key`;
END;
--> statement-breakpoint
CREATE TRIGGER `registrations_cancel`
AFTER UPDATE OF `cancelled_at` ON `registrations`
WHEN OLD.`cancelled_at` IS NULL AND NEW.`cancelled_at` IS NOT NULL
BEGIN
  UPDATE `ticket_types` SET `sold` = `sold` - `t`.`quantity`
  FROM `registration_tickets` AS `t`
  WHERE `t`.`registration_id` = NEW.`id` AND `ticket_types`.`event_id` = `t`.`event_id` AND `ticket_types`.`key` = `t`.`ticket_type_key`;
END;
--> statement-breakpoint
CREATE TRIGGER `registrations_restore`
AFTER UPDATE OF `cancelled_at` ON `registrations`
WHEN OLD.`cancelled_at` IS NOT NULL AND NEW.`cancelled_at` IS NULL
BEGIN
  UPDATE `ticket_types` SET `sold` = `sold` + `t`.`quantity`
  FROM `registration_tickets` AS `t`
  WHERE `t`.`registration_id` = NEW.`id` AND `ticket_types`.`event_id` = `t`.`event_id` AND `ticket_types`.`key` = `t`.`ticket_type_key`;
  SELECT RAISE(ABORT, 'ticket_type_capacity_reached') FROM `registration_tickets` AS `t`
  JOIN `ticket_types` AS `k` ON `k`.`event_id` = `t`.`event_id` AND `k`.`key` = `t`.`ticket_type_key`
  WHERE `t`.`registration_id` = NEW.`id` AND NEW.`source` = 'public' AND `k`.`sold` > `k`.`capacity`;
  SELECT RAISE(ABORT, 'event_capacity_reached') FROM `events`
  WHERE `id` = NEW.`event_id` AND NEW.`source` = 'public' AND (SELECT sum(`sold`) FROM `ticket_types` WHERE `event_id` = NEW.`event_id`) > `capacity`;
END;
--> statement-breakpoint
CREATE TRIGGER `registrations_delete`
BEFORE DELETE ON `registrations`
WHEN OLD.`cancelled_at` IS NULL
BEGIN
  UPDATE `ticket_types` SET `sold` = `sold` - `t`.`quantity`
  FROM `registration_tickets` AS `t`
  WHERE `t`.`registration_id` = OLD.`id` AND `ticket_types`.`event_id` = `t`.`event_id` AND `ticket_types`.`key` = `t`.`ticket_type_key`;
END;
--> statement-breakpoint
CREATE TRIGGER `payments_insert`
AFTER INSERT ON `payments`
BEGIN
  UPDATE `registrations` SET `paid_minor` = (SELECT coalesce(sum(`amount_minor` - `refunded_minor`), 0) FROM `payments` WHERE `registration_id` = NEW.`registration_id` AND `status` = 'completed')
  WHERE `id` = NEW.`registration_id`;
END;
--> statement-breakpoint
CREATE TRIGGER `payments_update`
AFTER UPDATE OF `amount_minor`, `refunded_minor`, `status` ON `payments`
BEGIN
  UPDATE `registrations` SET `paid_minor` = (SELECT coalesce(sum(`amount_minor` - `refunded_minor`), 0) FROM `payments` WHERE `registration_id` = NEW.`registration_id` AND `status` = 'completed')
  WHERE `id` = NEW.`registration_id`;
END;
--> statement-breakpoint
CREATE TRIGGER `payments_delete`
AFTER DELETE ON `payments`
BEGIN
  UPDATE `registrations` SET `paid_minor` = (SELECT coalesce(sum(`amount_minor` - `refunded_minor`), 0) FROM `payments` WHERE `registration_id` = OLD.`registration_id` AND `status` = 'completed')
  WHERE `id` = OLD.`registration_id`;
END;
--> statement-breakpoint
CREATE TRIGGER `registrations_check_in`
BEFORE UPDATE OF `checked_in_at` ON `registrations`
WHEN OLD.`checked_in_at` IS NULL AND NEW.`checked_in_at` IS NOT NULL AND NEW.`paid_minor` < NEW.`amount_due_minor`
BEGIN
  SELECT RAISE(ABORT, 'payment_required');
END;
