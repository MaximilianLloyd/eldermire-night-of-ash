import { FIXED_DT, MODELS_DIR, listFilesRecursive, recordResult } from './report.mjs';

// =============================================================================
// B1: Initial Zero Console Errors, Zero Exceptions, Zero Failed HTTP Requests
// =============================================================================

export function runBootCleanlinessCheck(telemetry, audioBoot, diskWavCount) {
  const { consoleErrors, pageExceptions, failedRequests, glbRequests, wavRequests } = telemetry;
  const failures = [];
  const expectedGlbCount = listFilesRecursive(MODELS_DIR, '.glb').length;
  const glb200 = glbRequests.filter((r) => r.status === 200).length;
  const wav200 = wavRequests.filter((r) => r.status === 200).length;

  if (consoleErrors.length > 0) {
    failures.push(...consoleErrors.map((e) => `Console error: ${e}`));
  }
  if (pageExceptions.length > 0) {
    failures.push(...pageExceptions.map((e) => `Uncaught exception: ${e}`));
  }
  if (failedRequests.length > 0) {
    failures.push(...failedRequests.map((e) => `Failed HTTP request: ${e}`));
  }
  if (expectedGlbCount > 0 && glb200 === 0) {
    failures.push(
      `Expected .glb model loads (disk has ${expectedGlbCount}), observed 0 HTTP 200s`
    );
  }
  if (wav200 === 0) {
    failures.push(
      `Expected .wav loads via live app (disk has ${diskWavCount}), observed 0 HTTP 200s`
    );
  }
  if (!audioBoot || audioBoot.totalManifest === 0) {
    failures.push(`audioDebug.totalManifest is 0 (got ${JSON.stringify(audioBoot)})`);
  } else if (audioBoot.loadedBuffers < audioBoot.totalManifest) {
    failures.push(
      `Not all manifest audio buffers loaded: ${audioBoot.loadedBuffers}/${audioBoot.totalManifest}`
    );
  }

  recordResult(
    'Suite B',
    'B1. Boot Cleanliness & Asset Loads',
    failures.length === 0,
    `0 errs, GLB 200s=${glb200}, WAV 200s=${wav200}, buffers=${audioBoot?.loadedBuffers ?? 0}/${audioBoot?.totalManifest ?? 0}`,
    failures
  );
}

// =============================================================================
// B8: 3D Geospaced Spatial Audio Verification
// =============================================================================

export async function runSpatialAudioTest(cdp) {
  const audioRes = await cdp.evaluate(`(() => {
    const h = window.__TEST_H__;
    const dt = ${FIXED_DT};
    h.setMoveInput(0, 0, false, false);

    const biomeCheckpoints = [
      { name: 'lantern_clearing', x: 0, z: 115 },
      { name: 'whispering_pines', x: -105, z: 135 },
      { name: 'blackwater_marsh', x: -88, z: -125 },
      { name: 'obsidian_citadel', x: 0, z: -195 },
    ];

    const tracking = [];
    for (const cp of biomeCheckpoints) {
      h.setPlayerPosition(cp.x, cp.z, 0);
      h.stepFrames(10, dt);
      const b = h.getKnightBounds();
      const ad = h.getAudioDebug();
      tracking.push({
        biome: cp.name,
        knightPos: b.pos,
        listenerPos: ad.listenerPos,
        registeredEmitters: ad.registeredEmitters,
        activeEmitters: ad.activeEmitters,
        loadedBuffers: ad.loadedBuffers,
        totalManifest: ad.totalManifest,
      });
    }

    // Return to Lantern Clearing near shrine and trigger a 3D spatial sound
    h.setPlayerPosition(0, 115, 0);
    h.stepFrames(10, dt);
    const bBefore = h.getKnightBounds();
    const adBefore = h.getAudioDebug();
    const spatialOk = h.testSpatialSoundAt(
      'parry_clang',
      bBefore.pos[0] + 8,
      bBefore.pos[1] + 1,
      bBefore.pos[2]
    );
    h.stepFrames(2, dt);
    const adAfter = h.getAudioDebug();

    return { tracking, adBefore, adAfter, spatialOk };
  })()`);

  const audioFailures = [];
  const ad = audioRes.adAfter;

  if (!ad || typeof ad.registeredEmitters !== 'number' || ad.registeredEmitters < 10) {
    audioFailures.push(
      `Expected audioDebug.registeredEmitters >= 10, got ${ad?.registeredEmitters}`
    );
  }
  if (!ad || ad.totalManifest <= 0 || ad.loadedBuffers < ad.totalManifest) {
    audioFailures.push(
      `Audio buffer manifest incomplete: loadedBuffers=${ad?.loadedBuffers}, totalManifest=${ad?.totalManifest}`
    );
  }

  // Verify listener tracks knight accurately across all 4 biomes
  let maxHorizErr = 0;
  for (let i = 0; i < audioRes.tracking.length; i++) {
    const t = audioRes.tracking[i];
    const lp = t.listenerPos;
    if (!lp || !Number.isFinite(lp.x) || !Number.isFinite(lp.y) || !Number.isFinite(lp.z)) {
      audioFailures.push(`Biome ${t.biome}: non-finite listenerPos (${JSON.stringify(lp)})`);
      continue;
    }
    const horizErr = Math.hypot(lp.x - t.knightPos[0], lp.z - t.knightPos[2]);
    const vertErr = Math.abs(lp.y - t.knightPos[1]);
    maxHorizErr = Math.max(maxHorizErr, horizErr);
    if (horizErr > 8.5 || vertErr > 6.5) {
      audioFailures.push(
        `Biome ${t.biome}: listenerPos (${lp.x.toFixed(1)}, ${lp.y.toFixed(1)}, ${lp.z.toFixed(1)}) diverged from knight (${t.knightPos[0].toFixed(1)}, ${t.knightPos[1].toFixed(1)}, ${t.knightPos[2].toFixed(1)})`
      );
    }
    if (i > 0) {
      const prev = audioRes.tracking[i - 1];
      const knightMove = Math.hypot(
        t.knightPos[0] - prev.knightPos[0],
        t.knightPos[2] - prev.knightPos[2]
      );
      const listenerMove = Math.hypot(
        lp.x - prev.listenerPos.x,
        lp.z - prev.listenerPos.z
      );
      if (Math.abs(listenerMove - knightMove) > 12) {
        audioFailures.push(
          `Teleport ${prev.biome}->${t.biome}: knight moved ${knightMove.toFixed(1)}u but listener moved ${listenerMove.toFixed(1)}u`
        );
      }
    }
  }

  if (!audioRes.spatialOk) {
    audioFailures.push(`testSpatialSoundAt('parry_clang', x+8, y+1, z) returned false`);
  }
  if (!(audioRes.adAfter.spatialPlays > audioRes.adBefore.spatialPlays)) {
    audioFailures.push(
      `spatialPlays did not increment after testSpatialSoundAt: before=${audioRes.adBefore.spatialPlays}, after=${audioRes.adAfter.spatialPlays}`
    );
  }

  recordResult(
    'Suite B',
    'B8. 3D Geospaced Spatial Audio',
    audioFailures.length === 0,
    `emitters=${ad?.registeredEmitters} (active=${ad?.activeEmitters}), spatialPlays=${audioRes.adBefore.spatialPlays}->${audioRes.adAfter.spatialPlays}, maxListenerErr=${maxHorizErr.toFixed(2)}u`,
    audioFailures
  );
}

// =============================================================================
// B9: Final End-of-Run Zero Console Errors / Exceptions / Failed Requests
// =============================================================================

export function runFinalErrorAudit(telemetry) {
  const { consoleErrors, pageExceptions, failedRequests } = telemetry;
  const finalFailures = [];
  if (consoleErrors.length > 0) {
    finalFailures.push(...consoleErrors.map((e) => `Console error: ${e}`));
  }
  if (pageExceptions.length > 0) {
    finalFailures.push(...pageExceptions.map((e) => `Uncaught exception: ${e}`));
  }
  if (failedRequests.length > 0) {
    finalFailures.push(...failedRequests.map((e) => `Failed HTTP request: ${e}`));
  }

  recordResult(
    'Suite B',
    'B9. End-of-Run Zero Error Audit',
    finalFailures.length === 0,
    `consoleErrors=${consoleErrors.length}, exceptions=${pageExceptions.length}, failedHTTP=${failedRequests.length}`,
    finalFailures
  );
}
