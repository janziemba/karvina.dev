import { execFile } from 'child_process';
import { existsSync } from 'fs';
import { join } from 'path';

/**
 * Runs one of the Playwright scripts in `scripts/` as a child process (so Metro never tries to
 * bundle Playwright) and returns its JSON stdout. The script's stderr is forwarded to our log.
 *
 * Rejects when the script is missing, exits with an error, or prints something that is not JSON.
 * A failure must surface as a source error – returning "no events" instead would make the sync
 * believe the source is empty and delete its events.
 */
export function runNodeScript<T>(
  scriptName: string,
  opts: { label: string; timeoutMs: number; maxBufferBytes: number },
): Promise<T> {
  const scriptPath = join(process.cwd(), 'scripts', scriptName);
  if (!existsSync(scriptPath)) {
    return Promise.reject(new Error(`script not found at ${scriptPath} (run from the repository root)`));
  }

  // A project-local browser install (.playwright-browsers, git-ignored) wins unless the caller chose a path.
  const localBrowsers = join(process.cwd(), '.playwright-browsers');
  const env =
    process.env.PLAYWRIGHT_BROWSERS_PATH || !existsSync(localBrowsers)
      ? process.env
      : { ...process.env, PLAYWRIGHT_BROWSERS_PATH: localBrowsers };

  return new Promise<T>((resolve, reject) => {
    execFile(
      process.execPath,
      [scriptPath],
      { timeout: opts.timeoutMs, maxBuffer: opts.maxBufferBytes, env },
      (err, stdout, stderr) => {
        if (stderr) console.log(stderr.trimEnd());
        if (err) {
          reject(new Error(`${opts.label} script failed: ${err.message}`));
          return;
        }
        if (!stdout?.trim()) {
          reject(new Error(`${opts.label} script returned empty output`));
          return;
        }
        try {
          resolve(JSON.parse(stdout) as T);
        } catch (e) {
          reject(new Error(`${opts.label} script output is not valid JSON: ${e instanceof Error ? e.message : e}`));
        }
      },
    );
  });
}
