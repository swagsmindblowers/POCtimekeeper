import { extractReferenceCandidates, normalizeLoose } from '../matterMatching/referenceMatching.util';

export interface MatterForHintMatching {
    caseReference: string;
    clientName: string;
}

// Deliberately dumb — returns the first reference-shaped string found, unresolved
// against any matter. Resolving it against known case references is the matcher's
// job (matterMatcher.utils.ts), same as it already does for title/url text, so that
// logic exists in exactly one place.
export function extractMatterReference(texts: string[]): string | null {
    for (const text of texts) {
        const candidates = extractReferenceCandidates(text);
        if (candidates.length > 0) {
            return candidates[0];
        }
    }
    return null;
}

// Unlike extractMatterReference, this IS resolved against known matters here — the
// spec calls for a fuzzy/case-insensitive substring match against client_name, so the
// "fuzzy" step happens once, at extraction time, and the matcher just looks up the result.
export function extractClientHint(texts: string[], matters: MatterForHintMatching[]): string | null {
    for (const matter of matters) {
        const normalizedClientName = normalizeLoose(matter.clientName || '');
        if (!normalizedClientName) {
            continue;
        }
        if (texts.some((text) => normalizeLoose(text).includes(normalizedClientName))) {
            return matter.clientName;
        }
    }
    return null;
}

const PROCESS_ACTIVITY_TYPES: Record<string, string> = {
    winword: 'document work',
    excel: 'document work',
    powerpnt: 'document work',
    acrobat: 'document work',
    acrord32: 'document work',
    outlook: 'email/correspondence',
    chrome: 'web research',
    msedge: 'web research',
    firefox: 'web research',
};

const CCMS_PATTERN = /ccms/i;

export function inferActivityType(processName: string | null, texts: string[]): string | null {
    if (texts.some((text) => CCMS_PATTERN.test(text))) {
        return 'CCMS';
    }

    if (processName) {
        const key = processName.toLowerCase().replace(/\.exe$/, '');
        if (PROCESS_ACTIVITY_TYPES[key]) {
            return PROCESS_ACTIVITY_TYPES[key];
        }
    }

    return null;
}
