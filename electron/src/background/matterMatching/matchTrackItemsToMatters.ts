import { MatterMatchType } from '../../enums/matter-match-type';
import { dbClient } from '../../drizzle/dbClient';
import { logManager } from '../../utils/log-manager';
import { MatchableItem, matchItemToMatter, MatterForMatching } from './matterMatcher.utils';

const logger = logManager.getLogger('matchTrackItemsToMatters');

// How far apart a UiaExtractions row's timestamp and a TrackItem's [beginDate, endDate]
// window can be and still be considered "the same window session" — see
// uiaCapture.schema.ts for why this is a best-effort correlation rather than a hard FK
// set at capture time.
const UIA_CORRELATION_TOLERANCE_MS = 5000;

interface RawMatter {
    id: number;
    caseReference: string;
    clientName: string;
    keywords: string | null;
    archived: boolean;
}

function toMatterForMatching(matter: RawMatter): MatterForMatching {
    let keywords: string[] = [];
    try {
        keywords = matter.keywords ? JSON.parse(matter.keywords) : [];
    } catch (e) {
        logger.error('Failed to parse keywords for matter', matter.id, e);
    }

    return {
        id: matter.id,
        caseReference: matter.caseReference,
        clientName: matter.clientName,
        keywords,
        archived: matter.archived,
    };
}

interface CorrelatableExtraction {
    app: string;
    uiaExtractionTimestamp: number;
    extractedMatterRef: string | null;
    extractedClientHint: string | null;
}

function findCorrelatedExtraction<T extends CorrelatableExtraction>(
    item: { app: string; beginDate: number; endDate: number },
    extractions: T[],
): T | undefined {
    return extractions.find(
        (extraction) =>
            extraction.app === item.app &&
            extraction.uiaExtractionTimestamp >= item.beginDate - UIA_CORRELATION_TOLERANCE_MS &&
            extraction.uiaExtractionTimestamp <= item.endDate + UIA_CORRELATION_TOLERANCE_MS,
    );
}

export interface MatchTrackItemsOptions {
    // Re-check items that already have a non-manual tag (e.g. after editing matter keywords),
    // instead of only items that have never been processed.
    rematch?: boolean;
    sinceMs?: number;
}

export interface MatchTrackItemsResult {
    processed: number;
    matched: number;
}

export async function matchTrackItemsToMatters(options: MatchTrackItemsOptions = {}): Promise<MatchTrackItemsResult> {
    const { rematch = false, sinceMs = 0 } = options;

    const [rawMatters, pendingItems, uiaExtractions] = await Promise.all([
        dbClient.findAllMatters(),
        rematch ? dbClient.findTrackItemsForRematch(sinceMs) : dbClient.findTrackItemsPendingMatch(sinceMs),
        dbClient.findUiaExtractionsSince(sinceMs),
    ]);

    if (pendingItems.length === 0) {
        return { processed: 0, matched: 0 };
    }

    const candidateMatters = rawMatters.map(toMatterForMatching);

    let matched = 0;

    for (const item of pendingItems) {
        const correlatedExtraction = findCorrelatedExtraction(item, uiaExtractions);

        const matchableItem: MatchableItem = {
            title: item.title,
            url: item.url,
            extractedMatterRef: correlatedExtraction?.extractedMatterRef ?? null,
            extractedClientHint: correlatedExtraction?.extractedClientHint ?? null,
        };

        const result = matchItemToMatter(matchableItem, candidateMatters);

        if (result) {
            await dbClient.upsertMatterTag(item.id, result.matterId, result.matchedText, result.matchType);
            if (result.matterId !== null) {
                matched += 1;
            }
        } else {
            await dbClient.upsertMatterTag(item.id, null, null, MatterMatchType.None);
        }
    }

    logger.debug(`Matter matching processed ${pendingItems.length} item(s), matched ${matched}`);

    return { processed: pendingItems.length, matched };
}
