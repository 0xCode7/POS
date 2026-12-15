CREATE TABLE `refund_number_sequence` (`singleton` integer PRIMARY KEY NOT NULL CHECK (`singleton` = 1), `next_value` integer NOT NULL CHECK (`next_value` > 0));
--> statement-breakpoint
INSERT INTO `refund_number_sequence` (`singleton`, `next_value`) VALUES (1, 1);
--> statement-breakpoint
CREATE TABLE `refunds` (`id` text PRIMARY KEY NOT NULL, `refund_number` text NOT NULL, `order_id` text NOT NULL, `payment_id` text NOT NULL, `amount_minor` integer NOT NULL CHECK (`amount_minor` > 0), `reason` text NOT NULL, `processed_by_user_id` text NOT NULL, `created_at` integer NOT NULL, FOREIGN KEY (`order_id`) REFERENCES `orders` (`id`) ON DELETE RESTRICT, FOREIGN KEY (`payment_id`) REFERENCES `payments` (`id`) ON DELETE RESTRICT, FOREIGN KEY (`processed_by_user_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT);
--> statement-breakpoint
CREATE UNIQUE INDEX `refunds_number_unique` ON `refunds` (`refund_number`);
--> statement-breakpoint
CREATE INDEX `refunds_order_created_idx` ON `refunds` (`order_id`, `created_at`);
--> statement-breakpoint
CREATE INDEX `refunds_actor_created_idx` ON `refunds` (`processed_by_user_id`, `created_at`);
--> statement-breakpoint
CREATE TABLE `refund_items` (`id` text PRIMARY KEY NOT NULL, `refund_id` text NOT NULL, `order_item_id` text NOT NULL, `item_name_snapshot` text NOT NULL, `unit_price_minor` integer NOT NULL, `quantity` integer NOT NULL CHECK (`quantity` > 0), `line_total_minor` integer NOT NULL CHECK (`line_total_minor` > 0), FOREIGN KEY (`refund_id`) REFERENCES `refunds` (`id`) ON DELETE RESTRICT, FOREIGN KEY (`order_item_id`) REFERENCES `order_items` (`id`) ON DELETE RESTRICT);
--> statement-breakpoint
CREATE INDEX `refund_items_refund_idx` ON `refund_items` (`refund_id`);
--> statement-breakpoint
CREATE TABLE `income_drawers` (`id` text PRIMARY KEY NOT NULL, `name` text NOT NULL, `description` text, `created_by_user_id` text NOT NULL, `created_at` integer NOT NULL, `updated_at` integer NOT NULL, `archived_at` integer, FOREIGN KEY (`created_by_user_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT);
--> statement-breakpoint
CREATE UNIQUE INDEX `income_drawers_name_unique` ON `income_drawers` (`name`);
--> statement-breakpoint
CREATE TABLE `income_transactions` (`id` text PRIMARY KEY NOT NULL, `drawer_id` text NOT NULL, `title` text NOT NULL, `amount_minor` integer NOT NULL CHECK (`amount_minor` > 0), `transaction_date` text NOT NULL, `notes` text, `created_by_user_id` text NOT NULL, `created_at` integer NOT NULL, `deleted_at` integer, `deleted_by_user_id` text, FOREIGN KEY (`drawer_id`) REFERENCES `income_drawers` (`id`) ON DELETE RESTRICT, FOREIGN KEY (`created_by_user_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT, FOREIGN KEY (`deleted_by_user_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT);
--> statement-breakpoint
CREATE INDEX `income_transactions_drawer_date_idx` ON `income_transactions` (`drawer_id`, `transaction_date`);
