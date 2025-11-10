CREATE TABLE `architectural_clarifications` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`problem_id` integer NOT NULL,
	`answered_by` text NOT NULL,
	`question` text NOT NULL,
	`answer` text NOT NULL,
	`date` integer NOT NULL,
	FOREIGN KEY (`problem_id`) REFERENCES `architectural_problems`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `architectural_decisions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`project_id` integer NOT NULL,
	`tag` text NOT NULL,
	`gist` text NOT NULL,
	`requirement` text NOT NULL,
	`rationale` text NOT NULL,
	`priority` text,
	`stakeholders` text,
	`status` text DEFAULT 'draft' NOT NULL,
	`owner` text,
	`author` text NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`date` integer NOT NULL,
	`assumptions` text,
	`risks` text,
	`defined` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects_project`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `architectural_decisions_tag_unique` ON `architectural_decisions` (`tag`);--> statement-breakpoint
CREATE TABLE `architectural_problems` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`project_id` integer NOT NULL,
	`context` text NOT NULL,
	`scope` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects_project`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `architectural_solutions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`problem_id` integer NOT NULL,
	`proposal` text NOT NULL,
	`status` text DEFAULT 'new' NOT NULL,
	`revised_by` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`problem_id`) REFERENCES `architectural_problems`(`id`) ON UPDATE no action ON DELETE cascade
);
