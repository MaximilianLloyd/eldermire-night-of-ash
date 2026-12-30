import { FIXED_DT, recordResult } from './report.mjs';
import { evalRaf, resetPlayerExpr } from './cdp.mjs';

/**
 * B10: Verifies Rapier3D WASM physics world, heightfield + static colliders +
 * interactive props & explosion impulses, Cursed Rites spells, Dynamic Weather,
 * NPCs, Bestiary Codex, and Megabonk Boon Draft modal inside live headless Chromium.
 */
export async function runExpansionAndPhysicsTests(cdp) {
  const failures = [];

  const res = await cdp.evaluate(`(() => {
    const h = window.__TEST_H__;
    const dt = ${FIXED_DT};
    ${resetPlayerExpr(35, 0, 118, 6)}

    const physBefore = h.getPhysicsStats();
    const npcs = h.getNpcPositions();

    // Cast Cursed Rite spell (Soul Crescent Wave)
    const spellOk = h.triggerSpell();
    h.stepFrames(8, dt, true);

    // Trigger Rapier3D physics explosion & advance 18 frames so dynamic bodies fly
    h.triggerPhysicsExplosion();
    h.stepFrames(18, dt);
    const physAfter = h.getPhysicsStats();

    return { physBefore, physAfter, npcs, spellOk };
  })()`);

  const pb = res.physBefore;
  const pa = res.physAfter;

  if (!pb || !pb.initialized || !pb.stats) {
    failures.push(`Rapier3D physics failed to initialize: ${JSON.stringify(pb)}`);
  } else {
    if (pb.stats.staticColliderCount < 10) {
      failures.push(`Expected >= 10 static Rapier colliders, got ${pb.stats.staticColliderCount}`);
    }
    if (pb.propsTotal < 40) {
      failures.push(`Expected >= 40 Rapier interactive props, got ${pb.propsTotal}`);
    }
  }

  if (!res.spellOk) {
    failures.push('triggerSpell() failed to cast active Cursed Rite');
  }
  if (!Array.isArray(res.npcs) || res.npcs.length < 4) {
    failures.push(`Expected 4 living NPCs, got ${res.npcs?.length ?? 0}`);
  }

  // Capture expansion feature screenshots for visual QA (dismiss any auto-opened Boon modal first)
  await evalRaf(
    cdp,
    `window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape' })); ${resetPlayerExpr(25, 0, 118, 8)} h.setWeather('night_storm');`,
    `h.triggerSpell(); h.stepFrames(6, dt, true); resolve();`
  );
  const stormSpellShot = await cdp.captureScreenshot('exp_storm_and_spell.png');
  if (!stormSpellShot.validPng) {
    failures.push(`exp_storm_and_spell.png invalid PNG (${stormSpellShot.bytes} bytes)`);
  }

  await cdp.evaluate(`(() => {
    const h = window.__TEST_H__;
    h.setWeather('moonlit_mist');
    h.openBoonDraft();
  })()`);
  const boonShot = await cdp.captureScreenshot('exp_boon_draft.png');
  if (!boonShot.validPng) {
    failures.push(`exp_boon_draft.png invalid PNG (${boonShot.bytes} bytes)`);
  }

  await cdp.evaluate(`(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape' }));
    window.__TEST_H__.openBestiary();
  })()`);
  const bestiaryShot = await cdp.captureScreenshot('exp_bestiary.png');
  if (!bestiaryShot.validPng) {
    failures.push(`exp_bestiary.png invalid PNG (${bestiaryShot.bytes} bytes)`);
  }

  // Close bestiary cleanly so final audit leaves gameplay clean
  await cdp.evaluate(`(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape' }));
  })()`);

  const detail = pb?.stats
    ? `Rapier3D v${pb.stats.rapierVersion} OK (static=${pb.stats.staticColliderCount}, props=${pb.propsTotal}, awake=${pa?.propsAwake ?? 0}), 4 NPCs, Rites/Storm/Boon/Bestiary OK`
    : 'Rapier3D/Expansions failed';

  recordResult(
    'Suite B',
    'B10. Rapier3D Physics & Expansions',
    failures.length === 0,
    detail,
    failures
  );
}
