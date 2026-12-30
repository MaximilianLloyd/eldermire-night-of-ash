#!/usr/bin/env node
/**
 * ELDERMIRE: NIGHT OF ASH — Exhaustive Animation & Spatial Audio Verification Suite
 *
 * Zero external npm dependencies (uses Node built-ins + headless Chrome via CDP
 * against a temporary `npx vite preview --port 4178 --host 127.0.0.1`).
 *
 * Suite A — Python-Generated WAV Asset Integrity (Disk & HTTP)
 * Suite B — Live Headless WebGL Animation & Geospaced Audio Verification
 *
 * Exits 0 ONLY when EVERY assertion passes; exits 1 with clear diagnostics otherwise.
 */

import fs from 'node:fs';
import {
  PREVIEW_URL,
  SHOTS_DIR,
  printReportTable,
  recordResult,
  results,
  sleep,
} from './tests/report.mjs';
import {
  attachPageTelemetry,
  bootTestHarness,
  forceKillProcessGroup,
  killProcessGroup,
  startHeadlessChrome,
  startVitePreview,
} from './tests/cdp.mjs';
import { runSuiteADisk, runSuiteAHttp } from './tests/wavSuite.mjs';
import { runAnimSuite } from './tests/animSuite.mjs';
import {
  runBootCleanlinessCheck,
  runFinalErrorAudit,
  runSpatialAudioTest,
} from './tests/audioSuite.mjs';
import { runExpansionAndPhysicsTests } from './tests/expansionSuite.mjs';

async function runSuiteB(cdp, diskWavCount) {
  // Clean previous screenshots directory so every file is fresh from this run
  fs.rmSync(SHOTS_DIR, { recursive: true, force: true });
  fs.mkdirSync(SHOTS_DIR, { recursive: true });

  const telemetry = await attachPageTelemetry(cdp);
  const { ready, audioBoot } = await bootTestHarness(cdp, telemetry);
  if (!ready) return;

  runBootCleanlinessCheck(telemetry, audioBoot, diskWavCount);
  await runAnimSuite(cdp);
  await runSpatialAudioTest(cdp);
  await runExpansionAndPhysicsTests(cdp);
  runFinalErrorAudit(telemetry);
}

async function main() {
  let previewProc = null;
  let chromeProc = null;
  let cdp = null;
  let cleanedUp = false;

  const cleanup = async () => {
    if (cleanedUp) return;
    cleanedUp = true;
    if (cdp) {
      cdp.close();
      cdp = null;
    }
    killProcessGroup(chromeProc);
    killProcessGroup(previewProc);
    await sleep(300);
    forceKillProcessGroup(chromeProc);
    forceKillProcessGroup(previewProc);
  };

  const onSignal = (sig) => {
    console.error(`\nReceived ${sig}; cleaning up Vite preview and headless Chrome...`);
    cleanup().finally(() => process.exit(1));
  };
  process.on('SIGINT', () => onSignal('SIGINT'));
  process.on('SIGTERM', () => onSignal('SIGTERM'));

  console.log('ELDERMIRE: NIGHT OF ASH — Starting Exhaustive Animation & Spatial Audio Suite\n');

  try {
    // 1. Suite A (Disk): Validate all WAV files in public/sfx/
    const diskInventory = await runSuiteADisk();

    // 2. Start temporary Vite preview server on http://127.0.0.1:4178
    console.log(`Starting temporary Vite preview server on ${PREVIEW_URL}...`);
    const preview = await startVitePreview();
    previewProc = preview.proc;

    // 3. Suite A (HTTP): Verify all WAV files serve HTTP 200 with exact matching bytes
    await runSuiteAHttp(diskInventory);

    // 4. Launch chrome-headless-shell with WebGL2 + Web Audio enabled via CDP
    console.log('Launching headless Chrome via Chrome DevTools Protocol...');
    const chrome = await startHeadlessChrome();
    chromeProc = chrome.proc;
    cdp = chrome.cdp;

    // 5. Suite B: Live Headless WebGL Animation & 3D Spatial Audio Verification
    await runSuiteB(cdp, diskInventory.length);
  } catch (err) {
    recordResult(
      'Runner',
      'Fatal Harness Error',
      false,
      err?.message ?? String(err),
      [err?.stack || String(err)]
    );
  } finally {
    await cleanup();
  }

  printReportTable();
  const anyFailed = results.length === 0 || results.some((r) => !r.passed);
  process.exit(anyFailed ? 1 : 0);
}

main();
