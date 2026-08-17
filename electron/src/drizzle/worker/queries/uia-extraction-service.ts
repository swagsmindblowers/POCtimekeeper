import { gte } from 'drizzle-orm';
import { NewUiaExtraction, UiaExtraction, uiaExtractions } from '../../uiaCapture.schema';
import { db } from '../db';

export interface UiaExtractionInput {
    app: string;
    uiaExtractionTimestamp: number;
    extractedMatterRef: string | null;
    extractedClientHint: string | null;
    activityType: string | null;
}

async function createUiaExtraction(input: UiaExtractionInput): Promise<UiaExtraction> {
    const now = Date.now();
    const values: NewUiaExtraction = { ...input, createdAt: now };
    const result = await db.insert(uiaExtractions).values(values).returning();
    return result[0]!;
}

async function findUiaExtractionsSince(sinceMs: number): Promise<UiaExtraction[]> {
    return db.select().from(uiaExtractions).where(gte(uiaExtractions.uiaExtractionTimestamp, sinceMs));
}

export const uiaExtractionService = {
    createUiaExtraction,
    findUiaExtractionsSince,
};

export type UiaExtractionService = typeof uiaExtractionService;
