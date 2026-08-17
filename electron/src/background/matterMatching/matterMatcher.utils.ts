import { MatterMatchType } from '../../enums/matter-match-type';
import {
    extractReferenceCandidates,
    FUZZY_OVERLAP_THRESHOLD,
    normalizeLoose,
    normalizeReference,
    wordOverlapScore,
    wordsOf,
} from './referenceMatching.util';

export interface MatchableItem {
    title?: string | null;
    url?: string | null;
    // From the UIA entity-extraction layer (Phase 1b), when available.
    // extractedMatterRef is an *unresolved* reference-shaped string spotted in the
    // window's accessible content — this function is what checks it against known
    // case references, same as it does for title/url text.
    // extractedClientHint is already resolved by the extraction layer to a specific
    // matter's client name (it does its own substring match against known clients),
    // so here it's just looked up directly.
    // Both are optional/undefined for callers without UIA data (tests, non-Windows).
    extractedMatterRef?: string | null;
    extractedClientHint?: string | null;
}

export interface MatterForMatching {
    id: number;
    caseReference: string;
    clientName: string;
    keywords: string[];
    archived?: boolean;
}

export interface MatterMatchResult {
    // null only for a Hint result where a reference-shaped string was spotted but
    // didn't match any known matter — there's no matter to suggest, just a signal
    // worth surfacing for manual review.
    matterId: number | null;
    matchedText: string;
    matchType: MatterMatchType.CaseReference | MatterMatchType.Keyword | MatterMatchType.Hint;
}

function buildHaystack(item: MatchableItem): string {
    return `${item.title || ''} ${item.url || ''}`;
}

/**
 * Deterministic string matching — no AI. Most specific signal wins, in this order:
 *   1. exact   — a case reference matches, whether spotted by the UIA extraction layer
 *                in the window's actual content (1a) or in the title/url (1b);
 *                tolerant of punctuation/spacing differences either way
 *   2. keyword — a client name resolved by the UIA layer (2a), or a full configured
 *                keyword/the client's name appearing verbatim in the title/url (2b)
 *   3. hint    — a partial/fuzzy keyword or client-name overlap in the title/url, or a
 *                reference-shaped string (from either source) that doesn't match any
 *                known matter — surfaced with no matter suggestion so it still shows
 *                up for manual review instead of silently vanishing
 * Among equally-specific matches, the first matter in the given list order wins.
 */
export function matchItemToMatter(
    item: MatchableItem,
    candidateMatters: MatterForMatching[],
): MatterMatchResult | null {
    const activeMatters = candidateMatters.filter((matter) => !matter.archived);

    // Tier 1a: a reference spotted in the window's actual content — more authoritative
    // than anything inferred from just the title, so it's checked first.
    if (item.extractedMatterRef) {
        const normalizedExtractedRef = normalizeReference(item.extractedMatterRef);
        for (const matter of activeMatters) {
            const normalizedReference = normalizeReference(matter.caseReference || '');
            if (normalizedReference && normalizedExtractedRef.includes(normalizedReference)) {
                return { matterId: matter.id, matchedText: matter.caseReference, matchType: MatterMatchType.CaseReference };
            }
        }
    }

    const rawHaystack = buildHaystack(item);
    const haystackIsEmpty = !rawHaystack.trim();
    const referenceHaystack = haystackIsEmpty ? '' : normalizeReference(rawHaystack);
    const looseHaystack = haystackIsEmpty ? '' : normalizeLoose(rawHaystack);

    // Tier 1b: case reference in the title/url, formatting-tolerant.
    if (!haystackIsEmpty) {
        for (const matter of activeMatters) {
            const normalizedReference = normalizeReference(matter.caseReference || '');
            if (normalizedReference && referenceHaystack.includes(normalizedReference)) {
                return { matterId: matter.id, matchedText: matter.caseReference, matchType: MatterMatchType.CaseReference };
            }
        }
    }

    // Tier 2a: a client name the UIA layer already resolved from the window's content.
    if (item.extractedClientHint) {
        const normalizedHint = normalizeLoose(item.extractedClientHint);
        const matchedMatter = activeMatters.find((matter) => normalizeLoose(matter.clientName || '') === normalizedHint);
        if (matchedMatter) {
            return { matterId: matchedMatter.id, matchedText: matchedMatter.clientName, matchType: MatterMatchType.Keyword };
        }
    }

    // Tier 2b: a full keyword, or the client's name, appears verbatim in the title/url.
    if (!haystackIsEmpty) {
        for (const matter of activeMatters) {
            for (const keyword of matter.keywords || []) {
                const normalizedKeyword = normalizeLoose(keyword || '');
                if (normalizedKeyword && looseHaystack.includes(normalizedKeyword)) {
                    return { matterId: matter.id, matchedText: keyword, matchType: MatterMatchType.Keyword };
                }
            }

            const normalizedClientName = normalizeLoose(matter.clientName || '');
            if (normalizedClientName && looseHaystack.includes(normalizedClientName)) {
                return { matterId: matter.id, matchedText: matter.clientName, matchType: MatterMatchType.Keyword };
            }
        }
    }

    // Tier 3a: partial/fuzzy overlap on a keyword or client name from the title/url
    // (e.g. only one name out of "Smith v Jones" is present, or not contiguous).
    if (!haystackIsEmpty) {
        const haystackWords = new Set(wordsOf(rawHaystack));
        let bestHint: MatterMatchResult | null = null;
        let bestScore = 0;

        for (const matter of activeMatters) {
            const phrases = [...(matter.keywords || []), matter.clientName].filter(Boolean);
            for (const phrase of phrases) {
                const score = wordOverlapScore(phrase, haystackWords);
                if (score >= FUZZY_OVERLAP_THRESHOLD && score > bestScore) {
                    bestScore = score;
                    bestHint = { matterId: matter.id, matchedText: phrase, matchType: MatterMatchType.Hint };
                }
            }
        }

        if (bestHint) {
            return bestHint;
        }
    }

    // Tier 3b: something reference-shaped is present — in the title/url, or spotted by
    // the UIA layer — but it doesn't match any known matter. Flag it rather than
    // silently discarding it, so a human can look.
    const referenceCandidates = haystackIsEmpty ? [] : extractReferenceCandidates(rawHaystack);
    const fallbackCandidate = referenceCandidates[0] || item.extractedMatterRef || null;
    if (fallbackCandidate) {
        return { matterId: null, matchedText: fallbackCandidate, matchType: MatterMatchType.Hint };
    }

    return null;
}
