import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { trackItems } from './schema';

// Phase 1b — fork-specific, additive. Kept separate from legalAid.schema.ts since it's
// a distinct capture concern (window content, not just the matter list/tags).
//
// trackItemId is deliberately nullable and NOT populated at capture time: the existing
// capture pipeline (watchAndSetAppTrackItem.ts, untouched) doesn't persist a TrackItems
// row for a window until you leave it, so no id exists yet at the moment this row is
// written. The matcher correlates this row to its TrackItems row later, by app name and
// timestamp proximity, once that row exists — see matchTrackItemsToMatters.ts.
export const uiaExtractions = sqliteTable(
    'UiaExtractions',
    {
        id: integer('id').primaryKey({ autoIncrement: true }),
        trackItemId: integer('trackItemId').references(() => trackItems.id, { onDelete: 'cascade' }),
        app: text('app').notNull(),
        uiaExtractionTimestamp: integer('uiaExtractionTimestamp').notNull(),
        extractedMatterRef: text('extractedMatterRef'),
        extractedClientHint: text('extractedClientHint'),
        activityType: text('activityType'),
        createdAt: integer('createdAt').notNull(),
    },
    (table) => {
        return {
            appIdx: index('uia_extractions_app').on(table.app),
            timestampIdx: index('uia_extractions_timestamp').on(table.uiaExtractionTimestamp),
            trackItemIdx: index('uia_extractions_track_item_id').on(table.trackItemId),
        };
    },
);

export type UiaExtraction = typeof uiaExtractions.$inferSelect;
export type NewUiaExtraction = typeof uiaExtractions.$inferInsert;
