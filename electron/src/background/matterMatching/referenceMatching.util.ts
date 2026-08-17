// Shared string-normalization/reference-detection helpers used by both title-based
// matching (matterMatcher.utils.ts) and UIA entity extraction (uiaCapture/entityExtraction.utils.ts),
// so the two stay consistent instead of drifting apart over time.

// Common UK legal-aid-style case-reference shapes. Heuristic and not exhaustive —
// safe to extend as real-world text turns up false negatives.
export const REFERENCE_PATTERNS: RegExp[] = [
    /\b\d{3,4}[/-]\d{6}\b/g, // UFN-style, e.g. 0801/123456
    /\b[A-Za-z]{1,3}[/-]\d{4,6}[/-]\d{4}\b/g, // e.g. PA-12345-2025, IM/12345/2025
];

export const MIN_WORD_LENGTH_FOR_FUZZY = 4;
export const FUZZY_OVERLAP_THRESHOLD = 0.5;

export function normalizeLoose(value: string): string {
    return value.toLowerCase().trim();
}

// Strips everything but letters/digits so formatting differences (dashes, slashes,
// spaces) between a stored case reference and however it appears in text don't cause
// a miss — "PA-63550-2025", "PA 63550 2025" and "PA/63550/2025" all normalize the same.
export function normalizeReference(value: string): string {
    return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function extractReferenceCandidates(text: string): string[] {
    const candidates = new Set<string>();
    for (const pattern of REFERENCE_PATTERNS) {
        const matches = text.match(pattern) || [];
        matches.forEach((match) => candidates.add(match));
    }
    return Array.from(candidates);
}

export function wordsOf(phrase: string): string[] {
    return normalizeLoose(phrase)
        .split(/[^a-z0-9]+/)
        .filter((word) => word.length >= MIN_WORD_LENGTH_FOR_FUZZY);
}

// Fraction of `phrase`'s significant words that appear somewhere in `haystackWords`.
export function wordOverlapScore(phrase: string, haystackWords: Set<string>): number {
    const words = wordsOf(phrase);
    if (words.length === 0) {
        return 0;
    }
    const matched = words.filter((word) => haystackWords.has(word)).length;
    return matched / words.length;
}
