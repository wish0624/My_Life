CREATE TABLE `documents` (
	`owner` text NOT NULL,
	`kind` text NOT NULL,
	`revision` integer NOT NULL,
	`data` text NOT NULL,
	`updated` integer NOT NULL,
	PRIMARY KEY(`owner`, `kind`)
);
--> statement-breakpoint
CREATE TABLE `images` (
	`owner` text NOT NULL,
	`hash` text NOT NULL,
	`bytes` integer NOT NULL,
	`created` integer NOT NULL,
	PRIMARY KEY(`owner`, `hash`)
);
