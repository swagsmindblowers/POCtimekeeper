import { execFile } from 'child_process';
import path from 'path';
import { logManager } from '../../utils/log-manager';

const logger = logManager.getLogger('readFocusedWindowUia');

// Copied alongside the running bundle by vite.config.ts's copyUiaScriptNow() —
// see that file for why it's an eager copy rather than a build hook.
const SCRIPT_PATH = path.resolve(__dirname, 'read-focused-window-uia.ps1');

const TIMEOUT_MS = 3000;
const MAX_BUFFER_BYTES = 5 * 1024 * 1024;

export interface UiaReadResult {
    processName: string | null;
    windowTitle: string | null;
    texts: string[];
}

// PowerShell's ConvertTo-Json collapses a single-element array to a bare scalar in
// some versions — normalize whatever comes back into a real string array.
function normalizeTexts(value: unknown): string[] {
    if (Array.isArray(value)) {
        return value.filter((v): v is string => typeof v === 'string');
    }
    if (typeof value === 'string' && value.length > 0) {
        return [value];
    }
    return [];
}

/**
 * Spawns the UIA capture script and returns its result, or null on any failure
 * (timeout, non-zero exit, unparseable output, or the script reporting its own
 * error). Windows-only — returns null immediately on any other platform.
 */
export function readFocusedWindowUia(): Promise<UiaReadResult | null> {
    if (process.platform !== 'win32') {
        return Promise.resolve(null);
    }

    return new Promise((resolve) => {
        execFile(
            'powershell.exe',
            ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', SCRIPT_PATH],
            { timeout: TIMEOUT_MS, windowsHide: true, maxBuffer: MAX_BUFFER_BYTES },
            (error, stdout, stderr) => {
                if (error) {
                    logger.debug('UIA read failed or timed out:', error.message, stderr);
                    resolve(null);
                    return;
                }

                try {
                    const parsed = JSON.parse(stdout);
                    if (parsed && typeof parsed.error === 'string') {
                        logger.debug('UIA script reported an error:', parsed.error);
                        resolve(null);
                        return;
                    }

                    resolve({
                        processName: typeof parsed.processName === 'string' ? parsed.processName : null,
                        windowTitle: typeof parsed.windowTitle === 'string' ? parsed.windowTitle : null,
                        texts: normalizeTexts(parsed.texts),
                    });
                } catch (parseError) {
                    logger.debug('Failed to parse UIA script output:', parseError, stdout?.slice(0, 200));
                    resolve(null);
                }
            },
        );
    });
}
