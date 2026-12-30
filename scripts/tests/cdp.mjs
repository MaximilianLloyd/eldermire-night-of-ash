import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import {
  CHROME_BIN,
  EXPECTED_HARNESS_METHODS,
  FIXED_DT,
  MAX_GROUND_PENETRATION,
  PREVIEW_HOST,
  PREVIEW_PORT,
  PREVIEW_URL,
  ROOT_DIR,
  SHOTS_DIR,
  recordCapturedShot,
  recordResult,
  sleep,
} from './report.mjs';

// =============================================================================
// Process Group Management
// =============================================================================

export function killProcessGroup(proc) {
  if (!proc || !proc.pid) return;
  try {
    // Signal the entire detached process group even if the leader (e.g. npx) already exited
    process.kill(-proc.pid, 'SIGTERM');
  } catch {
    try {
      proc.kill('SIGTERM');
    } catch {
      // Ignore already-dead process/group
    }
  }
}

export function forceKillProcessGroup(proc) {
  if (!proc || !proc.pid) return;
  try {
    // Always SIGKILL the entire detached process group to reap descendants like vite preview / Chrome GPU
    process.kill(-proc.pid, 'SIGKILL');
  } catch {
    try {
      proc.kill('SIGKILL');
    } catch {
      // Ignore already-dead process/group
    }
  }
}

// =============================================================================
// Process Launchers: Vite Preview & Chrome Headless Shell (CDP)
// =============================================================================

export async function startVitePreview() {
  const logs = [];
  const proc = spawn(
    'npx',
    ['vite', 'preview', '--port', String(PREVIEW_PORT), '--host', PREVIEW_HOST, '--strictPort'],
    {
      cwd: ROOT_DIR,
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, CI: '1' },
    }
  );

  let exited = false;
  let exitCode = null;
  proc.stdout.on('data', (chunk) => {
    logs.push(chunk.toString());
    if (logs.length > 40) logs.shift();
  });
  proc.stderr.on('data', (chunk) => {
    logs.push(chunk.toString());
    if (logs.length > 40) logs.shift();
  });
  proc.on('exit', (code) => {
    exited = true;
    exitCode = code;
  });

  const deadline = Date.now() + 25_000;
  while (Date.now() < deadline) {
    if (exited) {
      throw new Error(
        `Vite preview exited prematurely (code=${exitCode}). Output:\n${logs.join('')}`
      );
    }
    try {
      const res = await fetch(`${PREVIEW_URL}/`, { signal: AbortSignal.timeout(1500) });
      if (res.ok) {
        return { proc, logs };
      }
    } catch {
      // Still booting
    }
    await sleep(150);
  }

  killProcessGroup(proc);
  await sleep(200);
  forceKillProcessGroup(proc);
  throw new Error(
    `Timed out waiting for Vite preview on ${PREVIEW_URL}. Output:\n${logs.join('')}`
  );
}

export class CDPClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
  }

  async connect() {
    this.ws = new WebSocket(this.wsUrl);
    await new Promise((resolve, reject) => {
      const onOpen = () => {
        cleanup();
        resolve();
      };
      const onErr = (err) => {
        cleanup();
        reject(new Error(`CDP WebSocket connect error: ${err?.message ?? String(err)}`));
      };
      const cleanup = () => {
        this.ws.removeEventListener('open', onOpen);
        this.ws.removeEventListener('error', onErr);
      };
      this.ws.addEventListener('open', onOpen);
      this.ws.addEventListener('error', onErr);
    });

    this.ws.addEventListener('message', (ev) => {
      let msg;
      try {
        msg = JSON.parse(String(ev.data));
      } catch {
        return;
      }
      if (msg.id !== undefined) {
        const entry = this.pending.get(msg.id);
        if (!entry) return;
        this.pending.delete(msg.id);
        clearTimeout(entry.timer);
        if (msg.error) {
          entry.reject(new Error(`CDP ${entry.method} failed: ${msg.error.message}`));
        } else {
          entry.resolve(msg.result);
        }
      } else if (msg.method) {
        const handlers = this.listeners.get(msg.method);
        if (handlers) {
          for (const h of handlers) {
            try {
              h(msg.params ?? {});
            } catch {
              // Listener errors should not break CDP loop
            }
          }
        }
      }
    });

    this.ws.addEventListener('close', () => {
      for (const [, entry] of this.pending) {
        clearTimeout(entry.timer);
        entry.reject(new Error(`CDP WebSocket closed while awaiting ${entry.method}`));
      }
      this.pending.clear();
    });
  }

  on(eventName, handler) {
    if (!this.listeners.has(eventName)) {
      this.listeners.set(eventName, []);
    }
    this.listeners.get(eventName).push(handler);
  }

  send(method, params = {}, timeoutMs = 60_000) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error(`CDP socket not open when calling ${method}`));
    }
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP timeout after ${timeoutMs}ms calling ${method}`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer, method });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate(expression, { awaitPromise = true, timeoutMs = 60_000 } = {}) {
    const res = await this.send(
      'Runtime.evaluate',
      {
        expression,
        awaitPromise,
        returnByValue: true,
        userGesture: true,
      },
      timeoutMs
    );
    if (res.exceptionDetails) {
      const ex = res.exceptionDetails;
      const desc =
        ex.exception?.description || ex.exception?.value || ex.text || 'Unknown JS exception';
      throw new Error(`Browser eval exception: ${desc}`);
    }
    return res.result?.value;
  }

  async captureScreenshot(filename) {
    fs.mkdirSync(SHOTS_DIR, { recursive: true });
    const outPath = path.join(SHOTS_DIR, filename);
    const { data } = await this.send('Page.captureScreenshot', {
      format: 'png',
      fromSurface: true,
    });
    const buf = Buffer.from(data, 'base64');
    fs.writeFileSync(outPath, buf);
    const validPng =
      buf.length > 1000 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47;
    recordCapturedShot({ name: filename, path: outPath, bytes: buf.length, validPng });
    return { outPath, bytes: buf.length, validPng };
  }

  close() {
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore
      }
      this.ws = null;
    }
  }
}

export async function startHeadlessChrome() {
  if (!fs.existsSync(CHROME_BIN)) {
    throw new Error(`chrome-headless-shell binary not found at: ${CHROME_BIN}`);
  }

  const stderrChunks = [];
  const proc = spawn(
    CHROME_BIN,
    [
      '--remote-debugging-port=0',
      '--no-sandbox',
      '--disable-dev-shm-usage',
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--autoplay-policy=no-user-gesture-required',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--disable-backgrounding-occluded-windows',
      '--window-size=1280,720',
      'about:blank',
    ],
    {
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );

  let debugPort = null;
  let exited = false;
  let exitCode = null;

  proc.stderr.on('data', (chunk) => {
    const text = chunk.toString();
    stderrChunks.push(text);
    if (stderrChunks.length > 60) stderrChunks.shift();
    if (debugPort === null) {
      const m = text.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//);
      if (m) debugPort = Number(m[1]);
    }
  });
  proc.on('exit', (code) => {
    exited = true;
    exitCode = code;
  });

  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline && debugPort === null) {
    if (exited) {
      throw new Error(
        `chrome-headless-shell exited early (code=${exitCode}). Stderr:\n${stderrChunks.join('')}`
      );
    }
    await sleep(100);
  }

  if (debugPort === null) {
    killProcessGroup(proc);
    await sleep(200);
    forceKillProcessGroup(proc);
    throw new Error(
      `Timed out waiting for Chrome DevTools listening port. Stderr:\n${stderrChunks.join('')}`
    );
  }

  // Query page target from CDP JSON endpoint
  let pageWsUrl = null;
  const pageDeadline = Date.now() + 10_000;
  while (Date.now() < pageDeadline && !pageWsUrl) {
    try {
      const res = await fetch(`http://127.0.0.1:${debugPort}/json`, {
        signal: AbortSignal.timeout(2000),
      });
      if (res.ok) {
        const targets = await res.json();
        const page = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
        if (page) pageWsUrl = page.webSocketDebuggerUrl;
      }
    } catch {
      // Retry shortly
    }
    if (!pageWsUrl) await sleep(100);
  }

  if (!pageWsUrl) {
    killProcessGroup(proc);
    await sleep(200);
    forceKillProcessGroup(proc);
    throw new Error(`No CDP page target found on port ${debugPort}`);
  }

  const cdp = new CDPClient(pageWsUrl);
  try {
    await cdp.connect();
  } catch (err) {
    killProcessGroup(proc);
    await sleep(200);
    forceKillProcessGroup(proc);
    throw err;
  }
  return { proc, cdp, debugPort };
}

// =============================================================================
// Suite B Telemetry Attachment & Harness Boot
// =============================================================================

export async function attachPageTelemetry(cdp) {
  // Attach CDP telemetry BEFORE navigating so zero early errors/requests are missed
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Network.enable');
  await cdp.send('Log.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 1280,
    height: 720,
    deviceScaleFactor: 1,
    mobile: false,
  });

  const consoleErrors = [];
  const pageExceptions = [];
  const failedRequests = [];
  const requestMap = new Map();
  const glbRequests = [];
  const wavRequests = [];

  cdp.on('Runtime.exceptionThrown', (params) => {
    const ex = params.exceptionDetails;
    const text =
      ex?.exception?.description || ex?.exception?.value || ex?.text || 'Uncaught exception';
    const loc = ex?.url ? ` (${ex.url}:${ex.lineNumber ?? 0}:${ex.columnNumber ?? 0})` : '';
    pageExceptions.push(`${text}${loc}`);
  });

  cdp.on('Runtime.consoleAPICalled', (params) => {
    if (params.type === 'error') {
      const msg = (params.args ?? [])
        .map((a) => a.description || a.value || a.type)
        .join(' ');
      consoleErrors.push(`[console.error] ${msg}`);
    }
  });

  cdp.on('Log.entryAdded', (params) => {
    const e = params.entry;
    if (e && e.level === 'error') {
      const text = `[browser.log] ${e.source}: ${e.text}${e.url ? ` (${e.url})` : ''}`;
      if (!consoleErrors.includes(text)) {
        consoleErrors.push(text);
      }
    }
  });

  cdp.on('Network.requestWillBeSent', (params) => {
    requestMap.set(params.requestId, {
      url: params.request?.url ?? '',
      method: params.request?.method ?? 'GET',
    });
  });

  cdp.on('Network.responseReceived', (params) => {
    const url = params.response?.url ?? requestMap.get(params.requestId)?.url ?? '';
    const status = params.response?.status ?? 0;
    if (status >= 400) {
      failedRequests.push(`HTTP ${status} ${url}`);
    }
    if (/\.glb(\?|$)/i.test(url)) {
      glbRequests.push({ url, status });
    } else if (/\.wav(\?|$)/i.test(url)) {
      wavRequests.push({ url, status });
    }
  });

  cdp.on('Network.loadingFailed', (params) => {
    const req = requestMap.get(params.requestId);
    const url = req?.url ?? `<requestId:${params.requestId}>`;
    // Ignore benign favicon cancelation only if explicitly canceled; fail all real asset/page errors
    if (params.canceled && /favicon\.ico/i.test(url)) return;
    failedRequests.push(`Loading failed (${params.errorText || 'unknown'}): ${url}`);
  });

  return { consoleErrors, pageExceptions, failedRequests, glbRequests, wavRequests };
}

export async function bootTestHarness(cdp, telemetry) {
  // Navigate to live preview app
  await cdp.send('Page.navigate', { url: `${PREVIEW_URL}/` });

  // Wait for window.__ELDERMIRE__.getTestHarness() to become available
  const bootStart = Date.now();
  let harnessReady = false;
  let missingMethods = [];

  while (Date.now() - bootStart < 30_000) {
    const check = await cdp.evaluate(`(() => {
      const eng = window.__ELDERMIRE__;
      if (!eng || typeof eng.getTestHarness !== 'function') {
        return { ready: false };
      }
      const h = eng.getTestHarness();
      if (!h) return { ready: false };
      const expected = ${JSON.stringify(EXPECTED_HARNESS_METHODS)};
      const missing = expected.filter((m) => typeof h[m] !== 'function');
      return { ready: true, missing };
    })()`);

    if (check && check.ready) {
      harnessReady = true;
      missingMethods = check.missing || [];
      break;
    }
    await sleep(200);
  }

  if (!harnessReady || missingMethods.length > 0) {
    const errs = [];
    if (!harnessReady) {
      errs.push('Timed out waiting for window.__ELDERMIRE__.getTestHarness()');
    }
    if (missingMethods.length > 0) {
      errs.push(`Missing test harness methods: ${missingMethods.join(', ')}`);
    }
    errs.push(...telemetry.consoleErrors, ...telemetry.pageExceptions, ...telemetry.failedRequests);
    recordResult('Suite B', 'Harness Boot & Contract', false, 'Test harness unavailable', errs);
    return { ready: false, audioBoot: null };
  }

  // Start a fresh game & install helper reference on window for concise atomic evaluations
  await cdp.evaluate(`(() => {
    const h = window.__ELDERMIRE__.getTestHarness();
    window.__TEST_H__ = h;
    h.startNewGame();
    h.stepFrames(8, ${FIXED_DT});
    return true;
  })()`);

  // Wait for all manifest WAV buffers to finish fetching & decoding asynchronously
  const audioWaitDeadline = Date.now() + 20_000;
  let audioBoot = null;
  while (Date.now() < audioWaitDeadline) {
    audioBoot = await cdp.evaluate(`(() => {
      const h = window.__TEST_H__;
      h.stepFrames(2, ${FIXED_DT});
      return h.getAudioDebug();
    })()`);
    if (
      audioBoot &&
      audioBoot.totalManifest > 0 &&
      audioBoot.loadedBuffers >= audioBoot.totalManifest
    ) {
      break;
    }
    await sleep(200);
  }

  return { ready: true, audioBoot };
}

// =============================================================================
// Shared Harness Browser-Eval Helpers
// =============================================================================

export function resetPlayerExpr(settleFrames, x, z, afterFrames, yaw = 0) {
  const settle = settleFrames > 0 ? `h.stepFrames(${settleFrames}, dt);` : '';
  return `h.setMoveInput(0, 0, false, false); ${settle} h.setPlayerPosition(${x}, ${z}, ${yaw}); h.stepFrames(${afterFrames}, dt);`;
}

export function readSampleExpr(extraFields = '') {
  return `{ frame, minY: b.minY, maxY: b.maxY, groundY: b.groundY, penetration: b.penetration, scaleX: b.scale[0], scaleY: b.scale[1], scaleZ: b.scale[2], pos: b.pos${extraFields} }`;
}

export function boundsCheckerExpr({ includeRoll = false, trackMaxPen = false, prefix = '' } = {}) {
  const extraNums = includeRoll ? ', b.rollPivotY, b.rollRotX, b.rollRotZ' : '';
  const penTrack = trackMaxPen ? 'maxPen = Math.max(maxPen, b.penetration, b.groundY - b.minY);' : '';
  const nanMsg = includeRoll
    ? `\`${prefix}\${label}: NaN/non-finite bounds\``
    : `label + ': non-finite bounds'`;
  return `const checkBounds = (label) => {
    const b = h.getKnightBounds();
    const nums = [b.minY, b.maxY, b.groundY, b.penetration${extraNums}, ...b.pos, ...b.scale];
    if (nums.some((v) => typeof v !== 'number' || !Number.isFinite(v))) {
      errors.push(${nanMsg});
      return;
    }
    ${penTrack}
    if (b.penetration > ${MAX_GROUND_PENETRATION} || b.minY < b.groundY - ${MAX_GROUND_PENETRATION}) {
      errors.push(\`${prefix}\${label}: ground clipping pen=\${b.penetration.toFixed(4)} minY=\${b.minY.toFixed(4)} groundY=\${b.groundY.toFixed(4)}\`);
    }
  };`;
}

export async function evalRaf(cdp, preExpr, rafBody) {
  return cdp.evaluate(`(async () => {
    const h = window.__TEST_H__;
    const dt = ${FIXED_DT};
    ${preExpr}
    return await new Promise((resolve) => {
      requestAnimationFrame(() => { ${rafBody} });
    });
  })()`);
}
