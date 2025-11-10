CREATE TABLE `projects_changelog` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` integer NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` integer NOT NULL,
	`by` text NOT NULL,
	`revised_by` text,
	`status` text DEFAULT 'new' NOT NULL,
	`payload` text DEFAULT '{}' NOT NULL,
	`previous` text DEFAULT '{}' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `users_tenant`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `projects_changelog_entity_idx` ON `projects_changelog` (`entity_type`,`entity_id`);
--> statement-breakpoint
CREATE INDEX `projects_changelog_status_idx` ON `projects_changelog` (`status`);
--> statement-breakpoint
CREATE INDEX `projects_changelog_tenant_idx` ON `projects_changelog` (`tenant_id`);
--> statement-breakpoint
CREATE INDEX `projects_changelog_by_idx` ON `projects_changelog` (`by`);
--> statement-breakpoint
CREATE INDEX `projects_changelog_created_at_idx` ON `projects_changelog` (`created_at`);
