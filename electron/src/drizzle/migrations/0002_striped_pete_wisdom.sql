CREATE TABLE `UiaExtractions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`trackItemId` integer,
	`app` text NOT NULL,
	`uiaExtractionTimestamp` integer NOT NULL,
	`extractedMatterRef` text,
	`extractedClientHint` text,
	`activityType` text,
	`createdAt` integer NOT NULL,
	FOREIGN KEY (`trackItemId`) REFERENCES `TrackItems`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `uia_extractions_app` ON `UiaExtractions` (`app`);--> statement-breakpoint
CREATE INDEX `uia_extractions_timestamp` ON `UiaExtractions` (`uiaExtractionTimestamp`);--> statement-breakpoint
CREATE INDEX `uia_extractions_track_item_id` ON `UiaExtractions` (`trackItemId`);