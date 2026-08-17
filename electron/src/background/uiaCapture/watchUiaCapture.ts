import { dbClient } from '../../drizzle/dbClient';
import { appEmitter } from '../../utils/appEmitter';
import { logManager } from '../../utils/log-manager';
import { NormalizedActiveWindow } from '../watchTrackItems/watchForActiveWindow.utils';
import { extractClientHint, extractMatterReference, inferActivityType } from './entityExtraction.utils';
import { readFocusedWindowUia } from './readFocusedWindowUia';

const logger = logManager.getLogger('watchUiaCapture');

let isCapturing = false;

async function handleActiveWindowChanged(activeWindow: NormalizedActiveWindow) {
    // Skip overlapping runs rather than queue them — if focus changes again before a
    // slow UIA/PowerShell read finishes, the newer window is what matters, and we'll
    // pick it up on its own event once it settles.
    if (isCapturing) {
        return;
    }
    isCapturing = true;

    const captureStart = Date.now();

    try {
        const uiaResult = await readFocusedWindowUia();
        if (!uiaResult) {
            return;
        }

        const matters = await dbClient.findAllMatters();
        const mattersForHintMatching = matters.map((matter) => ({
            caseReference: matter.caseReference,
            clientName: matter.clientName,
        }));

        const charsRead = uiaResult.texts.reduce((sum, text) => sum + text.length, 0);

        const extractedMatterRef = extractMatterReference(uiaResult.texts);
        const extractedClientHint = extractClientHint(uiaResult.texts, mattersForHintMatching);
        const activityType = inferActivityType(uiaResult.processName, uiaResult.texts);

        const entityCount = [extractedMatterRef, extractedClientHint, activityType].filter(Boolean).length;

        // Privacy/deletion audit — debug-only, dev use. Written directly to stdout
        // (not through logManager) so it never reaches electron-log's file transport;
        // only counts and timing are recorded, never the raw accessibility-tree text.
        // Remove before any pilot deployment, per the spec this was built against.
        process.stdout.write(
            `[uiaCapture] processName=${uiaResult.processName ?? 'unknown'} charsRead=${charsRead} entityCount=${entityCount} durationMs=${Date.now() - captureStart}\n`,
        );

        await dbClient.createUiaExtraction({
            app: activeWindow.app,
            uiaExtractionTimestamp: captureStart,
            extractedMatterRef,
            extractedClientHint,
            activityType,
        });
        // uiaResult (and its raw texts) falls out of scope here — nothing beyond the
        // four extracted fields above is persisted or held anywhere.
    } catch (error) {
        logger.error('UIA capture pass failed:', error);
    } finally {
        isCapturing = false;
    }
}

// Phase 1b — additive and independent of the existing capture pipeline, same pattern
// as watchMatterMatching.ts: reacts to the same active-window-changed event the
// existing title capture already emits, but only ever writes to UiaExtractions.
// Windows-only; no-ops silently everywhere else.
export function watchUiaCapture() {
    if (process.platform !== 'win32') {
        logger.debug('UIA capture is Windows-only; no-op on this platform.');
        return;
    }

    logger.debug('Starting UIA capture listener');
    appEmitter.on('active-window-changed', handleActiveWindowChanged);
}

export function watchUiaCaptureCleanup() {
    appEmitter.removeListener('active-window-changed', handleActiveWindowChanged);
    isCapturing = false;
}
