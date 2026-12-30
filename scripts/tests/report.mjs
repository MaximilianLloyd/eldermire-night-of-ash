import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// =============================================================================
// Shared Configuration Constants
// =============================================================================

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const ROOT_DIR = path.resolve(__dirname, '..', '..');
export const SFX_DIR = path.join(ROOT_DIR, 'public', 'sfx');
export const MODELS_DIR = path.join(ROOT_DIR, 'public', 'models');
export const SPATIAL_AUDIO_SRC = path.join(ROOT_DIR, 'src', 'game', 'audio', 'spatialManifest.ts');
export const SHOTS_DIR = path.join(ROOT_DIR, '.anim_test_shots');

export const PREVIEW_HOST = '127.0.0.1';
export const PREVIEW_PORT = 4178;
export const PREVIEW_URL = `http://${PREVIEW_HOST}:${PREVIEW_PORT}`;

export const CHROME_BIN =
  '/home/max/.t3/tools/chrome-headless-shell/linux64/159.0.8154.112/chrome-headless-shell';

export const MAX_GROUND_PENETRATION = 0.08;
export const FIXED_DT = 1 / 60;

export const EXPECTED_HARNESS_METHODS = [
  'startNewGame',
  'stepFrames',
  'getKnightBounds',
  'setPlayerPosition',
  'triggerRoll',
  'triggerJump',
  'setMoveInput',
  'equipTestWeaponClass',
  'triggerLightAttack',
  'triggerHeavyAttack',
  'triggerAction',
  'toggleFirstPerson',
  'simulateEnemyHit',
  'getAudioDebug',
  'testSpatialSoundAt',
  'getEnemySamplePoses',
];

// =============================================================================
// Result Tracking & Formatted Reporting
// =============================================================================

/** @type {Array<{ suite: string, name: string, passed: boolean, detail: string, failures: string[] }>} */
export const results = [];

/** @type {Array<{ name: string, path: string, bytes: number, validPng: boolean }>} */
export const capturedShots = [];

export function recordResult(suite, name, passed, detail, failures = []) {
  results.push({ suite, name, passed, detail, failures });
  const tag = passed ? 'PASS' : 'FAIL';
  console.log(`[${tag}] [${suite}] ${name} — ${detail}`);
  if (!passed && failures.length > 0) {
    for (const f of failures.slice(0, 10)) {
      console.log(`       -> ${f}`);
    }
    if (failures.length > 10) {
      console.log(`       -> ... and ${failures.length - 10} more failure(s)`);
    }
  }
}

export function recordCapturedShot(shot) {
  capturedShots.push(shot);
}

function padRight(str, width) {
  const s = String(str);
  return s.length >= width ? s.slice(0, width) : s + ' '.repeat(width - s.length);
}

export function printReportTable() {
  const colSuite = 8;
  const colStatus = 8;
  const colTest = 44;
  const colDetail = 58;
  const totalWidth = colSuite + colStatus + colTest + colDetail + 13;
  const sep =
    '+' +
    '-'.repeat(colSuite + 2) +
    '+' +
    '-'.repeat(colStatus + 2) +
    '+' +
    '-'.repeat(colTest + 2) +
    '+' +
    '-'.repeat(colDetail + 2) +
    '+';

  console.log('\n' + '='.repeat(totalWidth));
  console.log(' ELDERMIRE: NIGHT OF ASH — ANIMATION & SPATIAL AUDIO TEST REPORT');
  console.log('='.repeat(totalWidth));
  console.log(sep);
  console.log(
    `| ${padRight('SUITE', colSuite)} | ${padRight('STATUS', colStatus)} | ${padRight('TEST CASE', colTest)} | ${padRight('DETAILS', colDetail)} |`
  );
  console.log(sep);

  for (const r of results) {
    console.log(
      `| ${padRight(r.suite, colSuite)} | ${padRight(r.passed ? 'PASS' : 'FAIL', colStatus)} | ${padRight(r.name, colTest)} | ${padRight(r.detail, colDetail)} |`
    );
  }
  console.log(sep);

  if (capturedShots.length > 0) {
    console.log(`\nScreenshots Directory: ${SHOTS_DIR}`);
    for (const shot of capturedShots) {
      const kb = (shot.bytes / 1024).toFixed(1);
      const status = shot.validPng ? 'OK' : 'INVALID';
      console.log(
        `  - ${padRight(shot.name, 30)} ${padRight(`${kb} KB`, 10)} [${status}]  ${shot.path}`
      );
    }
  } else {
    console.log(`\nScreenshots Directory: ${SHOTS_DIR} (none captured)`);
  }

  const failedResults = results.filter((r) => !r.passed);
  if (failedResults.length > 0) {
    console.log('\nFAILURE DIAGNOSTICS:');
    for (const r of failedResults) {
      console.log(`\n  [FAIL] [${r.suite}] ${r.name}`);
      console.log(`    Summary: ${r.detail}`);
      for (const f of r.failures) {
        console.log(`    - ${f}`);
      }
    }
  }

  const passedCount = results.filter((r) => r.passed).length;
  console.log('\n' + '='.repeat(totalWidth));
  console.log(
    ` FINAL SUMMARY: ${passedCount}/${results.length} PASSED, ${failedResults.length} FAILED  |  EXIT CODE: ${failedResults.length === 0 ? 0 : 1}`
  );
  console.log('='.repeat(totalWidth) + '\n');
}

// =============================================================================
// Utility Helpers
// =============================================================================

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Recursively collects all files with a given extension under `dir`.
 * Returns paths sorted relative to `dir` using POSIX slashes.
 */
export function listFilesRecursive(dir, ext) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  const walk = (cur, relPrefix) => {
    const entries = fs.readdirSync(cur, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(cur, entry.name);
      const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        walk(full, rel);
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith(ext)) {
        out.push({ rel, full });
      }
    }
  };
  walk(dir, '');
  out.sort((a, b) => a.rel.localeCompare(b.rel));
  return out;
}

// =============================================================================
// Shared Animation Sample Validators
// =============================================================================

export function validateRollDirSamples(locKey, dirLabel, samples, failures) {
  let maxPen = -Infinity;
  let maxRotX = 0;
  let maxRotZ = 0;
  let minScaleY = Infinity;
  let maxScaleY = -Infinity;

  for (const s of samples) {
    const nums = [
      s.minY,
      s.maxY,
      s.groundY,
      s.penetration,
      s.scaleX,
      s.scaleY,
      s.scaleZ,
      s.rollPivotY,
      s.rollRotX,
      s.rollRotZ,
      ...s.pos,
    ];
    if (nums.some((v) => typeof v !== 'number' || !Number.isFinite(v))) {
      failures.push(
        `${locKey}/${dirLabel} frame ${s.frame}: non-finite value in bounds (${JSON.stringify(s)})`
      );
      continue;
    }

    const effectivePen = Math.max(s.penetration, s.groundY - s.minY);
    if (effectivePen > maxPen) maxPen = effectivePen;

    if (s.penetration > MAX_GROUND_PENETRATION || s.minY < s.groundY - MAX_GROUND_PENETRATION) {
      failures.push(
        `${locKey}/${dirLabel} frame ${s.frame}: ground penetration=${s.penetration.toFixed(4)}, minY=${s.minY.toFixed(4)}, groundY=${s.groundY.toFixed(4)} (limit <= ${MAX_GROUND_PENETRATION})`
      );
    }

    maxRotX = Math.max(maxRotX, Math.abs(s.rollRotX));
    maxRotZ = Math.max(maxRotZ, Math.abs(s.rollRotZ));
    minScaleY = Math.min(minScaleY, s.scaleY);
    maxScaleY = Math.max(maxScaleY, s.scaleY);
  }

  if (maxRotX <= 1.5 && maxRotZ <= 1.5) {
    failures.push(
      `${locKey}/${dirLabel}: insufficient roll rotation (max|rotX|=${maxRotX.toFixed(3)}, max|rotZ|=${maxRotZ.toFixed(3)}; expected > 1.5 rad)`
    );
  }
  if (!(minScaleY < 0.94 || maxScaleY > 1.03)) {
    failures.push(
      `${locKey}/${dirLabel}: missing roll squash/stretch (scaleY range [${minScaleY.toFixed(3)}, ${maxScaleY.toFixed(3)}]; expected min < 0.94 or max > 1.03)`
    );
  }

  return {
    maxPen,
    maxRot: Math.max(maxRotX, maxRotZ),
    minScaleY,
    maxScaleY,
  };
}

export function validateLocomotionSamples(label, samples, includeXZInMsg) {
  const failures = [];
  let maxPen = -Infinity;
  let minTopRel = Infinity;
  let maxTopRel = -Infinity;
  let minBotRel = Infinity;
  let maxBotRel = -Infinity;
  let minPosRel = Infinity;
  let maxPosRel = -Infinity;
  let minSY = Infinity;
  let maxSY = -Infinity;
  let minSXZ = Infinity;
  let maxSXZ = -Infinity;

  for (const s of samples) {
    const nums = [s.minY, s.maxY, s.groundY, s.penetration, s.scaleX, s.scaleY, s.scaleZ, ...s.pos];
    if (nums.some((v) => !Number.isFinite(v))) {
      failures.push(`${label} frame ${s.frame}: non-finite value`);
      continue;
    }
    maxPen = Math.max(maxPen, s.penetration, s.groundY - s.minY);
    if (s.penetration > MAX_GROUND_PENETRATION || s.minY < s.groundY - MAX_GROUND_PENETRATION) {
      failures.push(
        `${label} frame ${s.frame}: ground penetration=${s.penetration.toFixed(4)}, minY=${s.minY.toFixed(4)}, groundY=${s.groundY.toFixed(4)}`
      );
    }
    minTopRel = Math.min(minTopRel, s.maxY - s.groundY);
    maxTopRel = Math.max(maxTopRel, s.maxY - s.groundY);
    minBotRel = Math.min(minBotRel, s.minY - s.groundY);
    maxBotRel = Math.max(maxBotRel, s.minY - s.groundY);
    minPosRel = Math.min(minPosRel, s.pos[1] - s.groundY);
    maxPosRel = Math.max(maxPosRel, s.pos[1] - s.groundY);
    minSY = Math.min(minSY, s.scaleY);
    maxSY = Math.max(maxSY, s.scaleY);
    minSXZ = Math.min(minSXZ, s.scaleX, s.scaleZ);
    maxSXZ = Math.max(maxSXZ, s.scaleX, s.scaleZ);
  }

  const bounceRange = Math.max(
    maxTopRel - minTopRel,
    maxBotRel - minBotRel,
    maxPosRel - minPosRel
  );
  const squashRange = Math.max(maxSY - minSY, maxSXZ - minSXZ);
  if (bounceRange <= 0.04) {
    failures.push(`${label} vertical bounce range too small: ${bounceRange.toFixed(4)} <= 0.04`);
  }
  if (squashRange <= 0.008) {
    const extra = includeXZInMsg ? `, scaleXZ delta=${(maxSXZ - minSXZ).toFixed(4)}` : '';
    failures.push(
      `${label} squash/stretch variance too small: scaleY delta=${(maxSY - minSY).toFixed(4)}${extra}`
    );
  }

  return { failures, maxPen, bounceRange, squashRange };
}

export function validateJumpSamples(triggered, samples) {
  const failures = [];
  if (!triggered) {
    failures.push('triggerJump() returned false');
  }

  let maxClearance = -Infinity;
  let apexIdx = 0;
  let maxPen = -Infinity;

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const nums = [s.minY, s.maxY, s.groundY, s.penetration, s.scaleY, ...s.pos];
    if (nums.some((v) => !Number.isFinite(v))) {
      failures.push(`Jump frame ${s.frame}: non-finite value`);
      continue;
    }
    const clearance = s.minY - s.groundY;
    if (clearance > maxClearance) {
      maxClearance = clearance;
      apexIdx = i;
    }
    maxPen = Math.max(maxPen, s.penetration, s.groundY - s.minY);
    if (s.penetration > MAX_GROUND_PENETRATION || s.minY < s.groundY - MAX_GROUND_PENETRATION) {
      failures.push(
        `Jump frame ${s.frame}: ground penetration=${s.penetration.toFixed(4)}, minY=${s.minY.toFixed(4)}, groundY=${s.groundY.toFixed(4)}`
      );
    }
  }

  if (maxClearance <= 0.45) {
    failures.push(`Insufficient jump lift: max(minY - groundY)=${maxClearance.toFixed(4)} <= 0.45`);
  }

  // Detect landing after apex and check landing squash
  let landIdx = -1;
  for (let i = apexIdx + 1; i < samples.length; i++) {
    if (samples[i].minY - samples[i].groundY < 0.09) {
      landIdx = i;
      break;
    }
  }

  let landMinScaleY = Infinity;
  if (landIdx === -1) {
    failures.push('Knight did not return to ground within 75 frames after jump');
  } else {
    const endWin = Math.min(samples.length - 1, landIdx + 14);
    for (let i = Math.max(apexIdx + 1, landIdx - 1); i <= endWin; i++) {
      landMinScaleY = Math.min(landMinScaleY, samples[i].scaleY);
    }
    if (landMinScaleY >= 0.97) {
      failures.push(
        `Missing landing squash after jump: min landing scaleY=${landMinScaleY.toFixed(4)} (expected < 0.97)`
      );
    }
  }

  return { failures, maxClearance, landMinScaleY, maxPen };
}

export function validateEnemySnapshots(snapshots) {
  const failures = [];
  const perEnemy = new Map();
  const ENEMY_GROUND_TOL = 0.16;

  for (let snapIdx = 0; snapIdx < snapshots.length; snapIdx++) {
    const list = snapshots[snapIdx];
    if (!Array.isArray(list)) {
      failures.push(`Snapshot ${snapIdx}: getEnemySamplePoses() did not return an array`);
      continue;
    }
    for (const e of list) {
      if (!e || typeof e.id !== 'string' || typeof e.archetype !== 'string') {
        failures.push(`Snapshot ${snapIdx}: malformed enemy sample ${JSON.stringify(e)}`);
        continue;
      }
      if (!Number.isFinite(e.minY) || !Number.isFinite(e.groundY) || !Number.isFinite(e.scaleY)) {
        failures.push(`Enemy ${e.id} (${e.archetype}) snap ${snapIdx}: non-finite values`);
        continue;
      }
      if (e.minY < e.groundY - ENEMY_GROUND_TOL) {
        failures.push(
          `Enemy ${e.id} (${e.archetype}) snap ${snapIdx}: below ground (minY=${e.minY.toFixed(3)}, groundY=${e.groundY.toFixed(3)})`
        );
      }
      if (e.scaleY <= 0.4 || e.scaleY >= 2.2) {
        failures.push(
          `Enemy ${e.id} (${e.archetype}) snap ${snapIdx}: abnormal scaleY=${e.scaleY.toFixed(3)}`
        );
      }

      let rec = perEnemy.get(e.id);
      if (!rec) {
        rec = {
          archetype: e.archetype,
          minMinY: e.minY,
          maxMinY: e.minY,
          minScaleY: e.scaleY,
          maxScaleY: e.scaleY,
          samples: 0,
        };
        perEnemy.set(e.id, rec);
      }
      rec.minMinY = Math.min(rec.minMinY, e.minY);
      rec.maxMinY = Math.max(rec.maxMinY, e.minY);
      rec.minScaleY = Math.min(rec.minScaleY, e.scaleY);
      rec.maxScaleY = Math.max(rec.maxScaleY, e.scaleY);
      rec.samples++;
    }
  }

  if (perEnemy.size === 0) {
    failures.push('No living Whispering Pines enemies sampled by getEnemySamplePoses()');
  } else {
    let anyAnimated = false;
    for (const rec of perEnemy.values()) {
      if (rec.maxMinY - rec.minMinY > 0.0005 || rec.maxScaleY - rec.minScaleY > 0.0005) {
        anyAnimated = true;
        break;
      }
    }
    if (!anyAnimated) {
      failures.push(
        `Sampled ${perEnemy.size} enemy/enemies but observed zero pose motion across 30 frames`
      );
    }
  }

  const archetypes = Array.from(new Set(Array.from(perEnemy.values()).map((r) => r.archetype)));
  return { failures, enemyCount: perEnemy.size, archetypes };
}
