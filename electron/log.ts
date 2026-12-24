import {
  appendFileSync,
  existsSync,
  mkdirSync,
  renameSync,
  statSync,
} from "node:fs";
import { join } from "node:path";
import { app } from "electron";
import { logLine } from "@/lib/log-line";

/**
 * Persistent file log: the packaged app is a dockless menu-bar app, so
 * console output goes nowhere a user can see. Tees console.log/warn/error
 * into userData/logs/app.log (rotated at ~1 MB, one old file kept) — scheduler failures and
 * updater steps stay diagnosable after the fact.
 */

let logPath: string | null = null;
const MAX_BYTES = 1024 * 1024;

/** Moves a full log aside, over the previous one. */
function rotate(path: string): void {
  if (existsSync(path) && statSync(path).size > MAX_BYTES) {
    renameSync(path, `${path}.1`);
  }
}

function write(level: string, args: unknown[]): void {
  if (!logPath) return;
  try {
    rotate(logPath);
    appendFileSync(logPath, logLine(new Date(), level, args));
  } catch {
    // Logging must never break the app.
  }
}

export function initFileLog(): void {
  try {
    const dir = join(app.getPath("userData"), "logs");
    mkdirSync(dir, { recursive: true });
    logPath = join(dir, "app.log");
    for (const level of ["log", "warn", "error"] as const) {
      const orig = console[level].bind(console);
      console[level] = (...args: unknown[]) => {
        orig(...args);
        write(level, args);
      };
    }
    write("log", [`--- Atelier ${app.getVersion()} started ---`]);
  } catch {
    logPath = null;
  }
}
