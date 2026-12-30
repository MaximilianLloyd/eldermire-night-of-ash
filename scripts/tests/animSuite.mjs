import {
  FIXED_DT,
  MAX_GROUND_PENETRATION,
  recordResult,
  validateEnemySnapshots,
  validateJumpSamples,
  validateLocomotionSamples,
  validateRollDirSamples,
} from './report.mjs';
import {
  boundsCheckerExpr,
  evalRaf,
  readSampleExpr,
  resetPlayerExpr,
} from './cdp.mjs';

// =============================================================================
// B2: Directional Dodge Rolls — ZERO GROUND PENETRATION + 4-Frame Filmstrip
// =============================================================================

async function runDodgeRollTests(cdp) {
  const rollLocations = [
    { label: 'Flat Lantern Clearing (0, 118)', key: 'flat', x: 0, z: 118, yaw: 0 },
    { label: 'Sloped Forest Hillside (-85, 132)', key: 'slope', x: -85, z: 132, yaw: 0 },
  ];
  const rollDirs = [
    { label: 'Forward', forward: 1, right: 0 },
    { label: 'Left', forward: 0, right: -1 },
    { label: 'Right', forward: 0, right: 1 },
    { label: 'Back', forward: -1, right: 0 },
  ];

  for (const loc of rollLocations) {
    const locFailures = [];
    let worstPen = -Infinity;
    let minObservedScaleY = Infinity;
    let maxObservedScaleY = -Infinity;
    let maxObservedRot = 0;

    for (const dir of rollDirs) {
      const res = await cdp.evaluate(`(() => {
        const h = window.__TEST_H__;
        const dt = ${FIXED_DT};
        ${resetPlayerExpr(65, loc.x, loc.z, 6, loc.yaw)}
        const triggered = h.triggerRoll(${dir.forward}, ${dir.right});
        const samples = [];
        const readBounds = (frame) => {
          const b = h.getKnightBounds();
          samples.push(${readSampleExpr(', rollPivotY: b.rollPivotY, rollRotX: b.rollRotX, rollRotZ: b.rollRotZ')});
        };
        readBounds(0);
        for (let f = 2; f <= 30; f += 2) {
          h.stepFrames(2, dt);
          readBounds(f);
        }
        return { triggered, samples };
      })()`);

      if (!res.triggered) {
        locFailures.push(
          `${loc.key}/${dir.label}: triggerRoll(${dir.forward},${dir.right}) returned false`
        );
        continue;
      }

      const stats = validateRollDirSamples(loc.key, dir.label, res.samples, locFailures);
      worstPen = Math.max(worstPen, stats.maxPen);
      maxObservedRot = Math.max(maxObservedRot, stats.maxRot);
      minObservedScaleY = Math.min(minObservedScaleY, stats.minScaleY);
      maxObservedScaleY = Math.max(maxObservedScaleY, stats.maxScaleY);
    }

    recordResult(
      'Suite B',
      `B2. Dodge Rolls — ${loc.label}`,
      locFailures.length === 0,
      `4 dirs | maxPen=${worstPen.toFixed(3)} | maxRot=${maxObservedRot.toFixed(2)}r | scaleY=[${minObservedScaleY.toFixed(2)},${maxObservedScaleY.toFixed(2)}]`,
      locFailures
    );
  }

  // 4-Frame Roll Filmstrip (deterministic re-trigger per phase so screenshot I/O never drifts timing)
  const filmstripPhases = [
    { file: 'anim_roll_01_launch.png', frames: 4 },
    { file: 'anim_roll_02_apex.png', frames: 12 },
    { file: 'anim_roll_03_tuck.png', frames: 20 },
    { file: 'anim_roll_04_land.png', frames: 27 },
  ];
  const filmFailures = [];
  for (const phase of filmstripPhases) {
    const ok = await evalRaf(
      cdp,
      resetPlayerExpr(65, 0, 118, 22),
      `const started = h.triggerRoll(1, 0); h.stepFrames(${phase.frames}, dt, true); resolve(started);`
    );
    if (!ok) {
      filmFailures.push(`${phase.file}: triggerRoll returned false`);
    }
    const shot = await cdp.captureScreenshot(phase.file);
    if (!shot.validPng) {
      filmFailures.push(`${phase.file}: invalid or tiny PNG (${shot.bytes} bytes)`);
    }
  }
  recordResult(
    'Suite B',
    'B2. 4-Frame Roll Filmstrip Captures',
    filmFailures.length === 0,
    'Captured anim_roll_01_launch..04_land.png',
    filmFailures
  );
}

// =============================================================================
// B3: Megabonk Walk & Sprint Cycles (40 frames each + screenshots)
// =============================================================================

async function runLocomotionPhase(cdp, cfg) {
  const samples = await cdp.evaluate(`(() => {
    const h = window.__TEST_H__;
    const dt = ${FIXED_DT};
    ${resetPlayerExpr(cfg.settleFrames, cfg.x, cfg.z, 15)}
    ${cfg.preLoopExpr}
    const samples = [];
    for (let frame = 1; frame <= 40; frame++) {
      ${cfg.perFrameExpr}
      h.stepFrames(1, dt);
      const b = h.getKnightBounds();
      samples.push(${readSampleExpr()});
    }
    h.setMoveInput(0, 0, false, false);
    return samples;
  })()`);

  const stats = validateLocomotionSamples(cfg.label, samples, cfg.includeXZInMsg);

  await evalRaf(
    cdp,
    `${resetPlayerExpr(cfg.shotSettleFrames, cfg.x, cfg.z, 15)} ${cfg.shotInputExpr}`,
    `h.stepFrames(22, dt, true); resolve();`
  );
  const shot = await cdp.captureScreenshot(cfg.shotFile);
  await cdp.evaluate(`window.__TEST_H__.setMoveInput(0, 0, false, false)`);
  if (!shot.validPng) {
    stats.failures.push(`${cfg.shotFile} invalid (${shot.bytes} bytes)`);
  }

  recordResult(
    'Suite B',
    cfg.testName,
    stats.failures.length === 0,
    `bounce=${stats.bounceRange.toFixed(3)}, squashDelta=${stats.squashRange.toFixed(3)}, maxPen=${stats.maxPen.toFixed(3)}`,
    stats.failures
  );
}

async function runLocomotionTests(cdp) {
  // Forward Walk (40 frames on open flat Lantern Clearing away from shrine at 0,112)
  await runLocomotionPhase(cdp, {
    label: 'Walk',
    testName: 'B3. Megabonk Walk Cycle (40f)',
    includeXZInMsg: true,
    settleFrames: 50,
    shotSettleFrames: 0,
    x: 8,
    z: 124,
    preLoopExpr: 'h.setMoveInput(1, 0, false, false);',
    perFrameExpr: '',
    shotInputExpr: 'h.setMoveInput(1, 0, false, false);',
    shotFile: 'anim_walk.png',
  });

  // Sprint with Turning (40 frames)
  await runLocomotionPhase(cdp, {
    label: 'Sprint',
    testName: 'B3. Megabonk Sprint + Turn Cycle (40f)',
    includeXZInMsg: false,
    settleFrames: 60,
    shotSettleFrames: 55,
    x: 10,
    z: 128,
    preLoopExpr: '',
    perFrameExpr:
      'if (frame <= 12) h.setMoveInput(1, 0, true, false); else if (frame <= 26) h.setMoveInput(1, 0.7, true, false); else h.setMoveInput(1, -0.7, true, false);',
    shotInputExpr: 'h.setMoveInput(1, 0.55, true, false);',
    shotFile: 'anim_sprint.png',
  });
}

// =============================================================================
// B4: Jump / Hop Cycle
// =============================================================================

async function runJumpTest(cdp) {
  const jumpRes = await cdp.evaluate(`(() => {
    const h = window.__TEST_H__;
    const dt = ${FIXED_DT};
    ${resetPlayerExpr(60, 0, 118, 10)}
    const triggered = h.triggerJump();
    const samples = [];
    for (let frame = 1; frame <= 75; frame++) {
      h.stepFrames(1, dt);
      const b = h.getKnightBounds();
      samples.push(${readSampleExpr()});
    }
    return { triggered, samples };
  })()`);

  const stats = validateJumpSamples(jumpRes.triggered, jumpRes.samples);
  recordResult(
    'Suite B',
    'B4. Jump / Hop Cycle',
    stats.failures.length === 0,
    `maxLift=${stats.maxClearance.toFixed(3)}, landSquashY=${Number.isFinite(stats.landMinScaleY) ? stats.landMinScaleY.toFixed(3) : 'n/a'}, maxPen=${stats.maxPen.toFixed(3)}`,
    stats.failures
  );
}

// =============================================================================
// B5: All 6 Weapon Classes (Light 3-Hit Combo + Heavy Attack + 2 Screenshots)
// =============================================================================

async function runWeaponClassTests(cdp) {
  const weaponPlans = [
    { cls: 'dagger', lightStepFrames: 18, heavyFrames: 36, shotFrame: 0 },
    { cls: 'sword', lightStepFrames: 28, heavyFrames: 48, shotFrame: 0 },
    { cls: 'axe', lightStepFrames: 36, heavyFrames: 58, shotFrame: 0 },
    { cls: 'polearm', lightStepFrames: 34, heavyFrames: 54, shotFrame: 0 },
    {
      cls: 'greatsword',
      lightStepFrames: 52,
      heavyFrames: 72,
      shotFrame: 28,
      shotFile: 'anim_attack_greatsword.png',
    },
    {
      cls: 'scythe',
      lightStepFrames: 34,
      heavyFrames: 56,
      shotFrame: 18,
      shotFile: 'anim_attack_scythe.png',
    },
  ];

  const weaponFailures = [];
  let classesPassed = 0;

  for (const plan of weaponPlans) {
    const wRes = await cdp.evaluate(`(() => {
      const h = window.__TEST_H__;
      const dt = ${FIXED_DT};
      ${resetPlayerExpr(80, 0, 118, 8)}
      h.equipTestWeaponClass(${JSON.stringify(plan.cls)});
      h.stepFrames(4, dt);

      const errors = [];
      let maxPen = -Infinity;
      let sampleCount = 0;
      ${boundsCheckerExpr({ includeRoll: true, trackMaxPen: true, prefix: `${plan.cls} ` })}
      const sampleStep = (frames, label) => {
        for (let f = 2; f <= frames; f += 2) {
          h.stepFrames(2, dt);
          sampleCount++;
          checkBounds(label + ' f' + f);
        }
      };
      const triggerWithRetry = (fnName, maxRetrySteps) => {
        if (h[fnName]()) return true;
        for (let r = 0; r < maxRetrySteps; r++) {
          h.stepFrames(2, dt);
          if (h[fnName]()) return true;
        }
        return false;
      };

      // 3-Hit Light Combo
      const hits = [];
      for (let hitIdx = 1; hitIdx <= 3; hitIdx++) {
        const ok = triggerWithRetry('triggerLightAttack', 20);
        hits.push(ok);
        if (!ok) errors.push(\`${plan.cls}: light combo hit \${hitIdx} failed to trigger\`);
        sampleStep(${plan.lightStepFrames}, 'light_' + hitIdx);
      }

      // Recover stamina cleanly before Heavy Attack
      h.stepFrames(95, dt);
      h.setPlayerPosition(0, 118, 0);
      h.stepFrames(6, dt);

      const heavyOk = triggerWithRetry('triggerHeavyAttack', 20);
      if (!heavyOk) errors.push('${plan.cls}: heavy attack failed to trigger');
      sampleStep(${plan.heavyFrames}, 'heavy');

      return { hits, heavyOk, maxPen, sampleCount, errors };
    })()`);

    if (wRes.errors.length === 0) {
      classesPassed++;
    } else {
      weaponFailures.push(...wRes.errors);
    }

    // Capture dramatic mid-swing screenshots for Greatsword & Scythe
    if (plan.shotFile) {
      const shotStarted = await evalRaf(
        cdp,
        `${resetPlayerExpr(95, 0, 118, 18)} h.equipTestWeaponClass(${JSON.stringify(plan.cls)}); h.stepFrames(4, dt);`,
        `const ok = h.triggerHeavyAttack(); h.stepFrames(${plan.shotFrame}, dt, true); resolve(ok);`
      );
      if (!shotStarted) {
        weaponFailures.push(`${plan.shotFile}: triggerHeavyAttack returned false`);
      }
      const shot = await cdp.captureScreenshot(plan.shotFile);
      if (!shot.validPng) {
        weaponFailures.push(`${plan.shotFile}: invalid PNG (${shot.bytes} bytes)`);
      }
    }
  }

  recordResult(
    'Suite B',
    'B5. All 6 Weapon Classes (3-Hit + Heavy)',
    weaponFailures.length === 0,
    `${classesPassed}/6 classes clean (dagger..scythe) + greatsword/scythe shots`,
    weaponFailures
  );
}

// =============================================================================
// B6: Guard, Timed Parry (+ anim_parry.png), Consumables, Interact, Level-Up & 1P
// =============================================================================

async function runCombatActionsAndFirstPersonTest(cdp) {
  const b6Failures = [];
  const checkBoundsExpr = boundsCheckerExpr();

  // 1. Sustained Guard (block)
  const guardRes = await cdp.evaluate(`(() => {
    const h = window.__TEST_H__;
    const dt = ${FIXED_DT};
    const errors = [];
    ${checkBoundsExpr}
    ${resetPlayerExpr(80, 0, 118, 10)}
    h.setMoveInput(0, 0, false, true);
    for (let f = 2; f <= 20; f += 2) {
      h.stepFrames(2, dt);
      checkBounds('guard_f' + f);
    }
    const guardOutcome = h.simulateEnemyHit(false);
    for (let f = 2; f <= 12; f += 2) {
      h.stepFrames(2, dt);
      checkBounds('guard_hit_f' + f);
    }
    h.setMoveInput(0, 0, false, false);
    h.stepFrames(45, dt);
    return { guardOutcome, errors };
  })()`);

  b6Failures.push(...guardRes.errors);
  if (typeof guardRes.guardOutcome !== 'string' || guardRes.guardOutcome.length === 0) {
    b6Failures.push(
      `Guard simulateEnemyHit(false) returned invalid outcome: ${JSON.stringify(guardRes.guardOutcome)}`
    );
  }

  // 2. Timed Parry + anim_parry.png capture
  const parryRes = await evalRaf(
    cdp,
    resetPlayerExpr(55, 0, 118, 18),
    `h.setMoveInput(0, 0, false, true); h.stepFrames(3, dt); const outcome = h.simulateEnemyHit(true); h.stepFrames(4, dt, true); resolve({ outcome, bounds: h.getKnightBounds() });`
  );

  const parryShot = await cdp.captureScreenshot('anim_parry.png');
  if (!parryShot.validPng) {
    b6Failures.push(`anim_parry.png invalid PNG (${parryShot.bytes} bytes)`);
  }
  if (typeof parryRes.outcome !== 'string' || !parryRes.outcome.toLowerCase().includes('parry')) {
    b6Failures.push(
      `Timed parry simulateEnemyHit(true) expected 'parry', got "${parryRes.outcome}"`
    );
  }
  if (
    parryRes.bounds.penetration > MAX_GROUND_PENETRATION ||
    parryRes.bounds.minY < parryRes.bounds.groundY - MAX_GROUND_PENETRATION
  ) {
    b6Failures.push(
      `Parry clipping: pen=${parryRes.bounds.penetration.toFixed(4)}, minY=${parryRes.bounds.minY.toFixed(4)}`
    );
  }

  // 3. Consumables (drink, coat), Interact Kneel, Weapon Swap, Level-Up Flourish & First-Person View
  const actionsRes = await cdp.evaluate(`(() => {
    const h = window.__TEST_H__;
    const dt = ${FIXED_DT};
    const errors = [];
    ${checkBoundsExpr}
    const verifySteps = (label, frames) => {
      for (let f = 2; f <= frames; f += 2) {
        h.stepFrames(2, dt);
        checkBounds(label + '_f' + f);
      }
    };

    // Finish parry recovery
    h.setMoveInput(0, 0, false, false);
    verifySteps('parry_recover', 20);

    // Exercise every triggerAction kind
    const actions = [
      { kind: 'drink', frames: 28 },
      { kind: 'coat', frames: 28 },
      { kind: 'interact', frames: 28 },
      { kind: 'swap', frames: 20 },
      { kind: 'levelup', frames: 32 },
    ];
    for (const act of actions) {
      h.triggerAction(act.kind);
      verifySteps('action_' + act.kind, act.frames);
    }

    // First-Person View toggle, walk, attack, and restore Third-Person
    const fpEnabled = h.toggleFirstPerson();
    if (fpEnabled !== true) {
      errors.push('toggleFirstPerson() did not return true when enabling FP view');
    }
    h.setMoveInput(1, 0, false, false);
    verifySteps('fp_walk', 16);
    h.setMoveInput(0, 0, false, false);
    h.triggerLightAttack();
    verifySteps('fp_attack', 24);

    const fpDisabled = h.toggleFirstPerson();
    if (fpDisabled !== false) {
      errors.push('toggleFirstPerson() did not return false when restoring 3P view');
    }
    verifySteps('fp_restore', 10);

    return { fpEnabled, fpDisabled, errors };
  })()`);

  b6Failures.push(...actionsRes.errors);

  recordResult(
    'Suite B',
    'B6. Guard, Parry, Actions & 1P View',
    b6Failures.length === 0,
    `guard=${guardRes.guardOutcome}, parry=${parryRes.outcome}, 5 actions + 1P toggle OK`,
    b6Failures
  );
}

// =============================================================================
// B7: Enemy Animations (Whispering Pines)
// =============================================================================

async function runEnemyAnimationTest(cdp) {
  const enemyRes = await cdp.evaluate(`(() => {
    const h = window.__TEST_H__;
    const dt = ${FIXED_DT};
    h.setMoveInput(0, 0, false, false);

    // Probe Whispering Pines spots (biome center + road + deterministic roadside anchors)
    const spots = [
      { x: -105, z: 135 },
      { x: -10, z: 42 },
      { x: -76, z: 134 },
      { x: -116, z: 144 },
      { x: 14, z: 24 },
    ];

    let chosenSpot = spots[0];
    let initialPoses = [];
    for (const spot of spots) {
      h.setPlayerPosition(spot.x, spot.z, 0);
      h.stepFrames(12, dt);
      const poses = h.getEnemySamplePoses();
      if (Array.isArray(poses) && poses.length > 0) {
        chosenSpot = spot;
        initialPoses = poses;
        break;
      }
    }

    const snapshots = [initialPoses];
    for (let i = 0; i < 10; i++) {
      h.stepFrames(3, dt);
      snapshots.push(h.getEnemySamplePoses());
    }
    return { chosenSpot, snapshots };
  })()`);

  const stats = validateEnemySnapshots(enemyRes.snapshots);
  recordResult(
    'Suite B',
    'B7. Enemy Animations (Whispering Pines)',
    stats.failures.length === 0,
    `${stats.enemyCount} enemies (${stats.archetypes.join(', ') || 'none'}) above ground & animating`,
    stats.failures
  );
}

// =============================================================================
// Suite B Animation Orchestrator (B2..B7)
// =============================================================================

export async function runAnimSuite(cdp) {
  await runDodgeRollTests(cdp);
  await runLocomotionTests(cdp);
  await runJumpTest(cdp);
  await runWeaponClassTests(cdp);
  await runCombatActionsAndFirstPersonTest(cdp);
  await runEnemyAnimationTest(cdp);
}
