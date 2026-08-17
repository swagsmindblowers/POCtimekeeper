import { describe, expect, it } from 'vitest';
import {
    extractClientHint,
    extractMatterReference,
    inferActivityType,
} from '../background/uiaCapture/entityExtraction.utils';

describe('extractMatterReference', () => {
    it('returns the first reference-shaped string found across texts', () => {
        const result = extractMatterReference(['Some heading', 'Ref: PA-63550-2025', 'Other text']);

        expect(result).toBe('PA-63550-2025');
    });

    it('recognizes UFN-style references too', () => {
        expect(extractMatterReference(['UFN 0801/123456 on file'])).toBe('0801/123456');
    });

    it('returns null when nothing looks like a reference', () => {
        expect(extractMatterReference(['Just some ordinary text', 'Another line'])).toBeNull();
    });

    it('returns null for an empty text list', () => {
        expect(extractMatterReference([])).toBeNull();
    });
});

describe('extractClientHint', () => {
    const matters = [
        { caseReference: 'PA-63550-2025', clientName: 'Smith' },
        { caseReference: 'PA-11111-2024', clientName: 'Jones' },
    ];

    it('matches a client name appearing anywhere in the texts, case-insensitively', () => {
        expect(extractClientHint(['Letter to Mr SMITH re tenancy'], matters)).toBe('Smith');
    });

    it('returns the first matter whose client name is found, in list order', () => {
        expect(extractClientHint(['Correspondence with Jones and Smith'], matters)).toBe('Smith');
    });

    it('returns null when no client name is present', () => {
        expect(extractClientHint(['Unrelated document text'], matters)).toBeNull();
    });

    it('returns null for an empty text list', () => {
        expect(extractClientHint([], matters)).toBeNull();
    });
});

describe('inferActivityType', () => {
    it('maps known process names to an activity type', () => {
        expect(inferActivityType('WINWORD', [])).toBe('document work');
        expect(inferActivityType('OUTLOOK', [])).toBe('email/correspondence');
        expect(inferActivityType('chrome', [])).toBe('web research');
        expect(inferActivityType('msedge.exe', [])).toBe('web research');
    });

    it('detects CCMS from text content regardless of process', () => {
        expect(inferActivityType('chrome', ['client.ccms.legalservices.gov.uk'])).toBe('CCMS');
    });

    it('prefers CCMS detection over the process-name lookup', () => {
        expect(inferActivityType('msedge', ['Open case in CCMS'])).toBe('CCMS');
    });

    it('returns null for an unrecognized process with no CCMS signal', () => {
        expect(inferActivityType('notepad', ['just some text'])).toBeNull();
    });

    it('returns null when process name is null and nothing matches', () => {
        expect(inferActivityType(null, ['nothing useful'])).toBeNull();
    });
});
