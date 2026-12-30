import { RARITY_COLORS } from '../config';
import { castActiveSpell, cycleActiveSpell } from './combatLoop';
import { openPendingBoonDraft, tryInteract } from './interactions';
import type { EngineContext } from './types';

export function getMoveAxes(keys: ReadonlySet<string>): { forward: number; right: number } {
  let forward = 0;
  let right = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) forward += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) forward -= 1;
  if (keys.has('KeyD')) right += 1;
  if (keys.has('KeyA')) right -= 1;
  return { forward, right };
}

/**
 * Binds mouse, pointer-lock, wheel, and keyboard controls to the GameEngine context,
 * returning a cleanup callback for `GameEngine.dispose()`.
 */
export function bindEngineInputs(
  ctx: EngineContext,
  handleResize: () => void
): () => void {
  const onPointerLockChange = () => {
    ctx.pointerLocked = document.pointerLockElement === ctx.canvas;
    ctx.hud.setPointerLockHint(ctx.pointerLocked);
  };

  const onMouseDown = (e: MouseEvent) => {
    if (ctx.mode !== 'playing' || ctx.isAnyUiBlocking()) return;
    ctx.audio.init();
    // Playtester fix: click-to-lock pointer without wasting an accidental swing
    if (!ctx.pointerLocked) {
      ctx.requestPointerLock();
      return;
    }
    if (e.button === 0) {
      ctx.player.triggerLightAttack();
    } else if (e.button === 2) {
      ctx.rmbHeld = true;
      ctx.player.triggerHeavyAttack();
    } else if (e.button === 1) {
      e.preventDefault();
      ctx.toggleLockOn();
    }
  };

  const onMouseUp = (e: MouseEvent) => {
    if (e.button === 2) ctx.rmbHeld = false;
  };

  const onContextMenu = (e: MouseEvent) => e.preventDefault();

  const onMouseMove = (e: MouseEvent) => {
    if (!ctx.pointerLocked || ctx.isAnyUiBlocking()) return;
    ctx.mouseDeltaX += e.movementX;
    ctx.mouseDeltaY += e.movementY;
  };

  const onWheel = (e: WheelEvent) => {
    if (ctx.mode !== 'playing' || ctx.isAnyUiBlocking()) return;
    if (Math.abs(e.deltaY) > 10 && ctx.player.state.secondaryWeapon) {
      ctx.player.swapActiveWeapon();
      ctx.audio.playWeaponSwap();
    }
  };

  const closeAllSecondaryModals = () => {
    if (ctx.inventoryModal.isOpen()) ctx.inventoryModal.close();
    if (ctx.mapModal.isOpen()) ctx.mapModal.close();
    if (ctx.bestiaryModal.isOpen()) ctx.bestiaryModal.close();
    if (ctx.npcModal.isOpen()) ctx.npcModal.close();
  };

  const onKeyDown = (e: KeyboardEvent) => {
    const code = e.code;
    ctx.keys.add(code);

    if (ctx.mode !== 'playing') return;

    if (code === 'F1') {
      e.preventDefault();
      const visible = ctx.hud.toggleControlsLegend();
      ctx.audio.playUiClick();
      ctx.hud.showToast(
        visible ? 'Controls Legend Shown [F1]' : 'Controls Legend Hidden [F1]',
        '#d4a957'
      );
      return;
    }

    if (code === 'Tab' || code === 'KeyI') {
      e.preventDefault();
      if (ctx.hud.isBlockingModalOpen() || ctx.paused || ctx.boonDraftModal.isOpen()) return;
      if (ctx.inventoryModal.isOpen()) {
        ctx.inventoryModal.close();
        ctx.audio.playUiClick();
        ctx.requestPointerLock();
      } else {
        closeAllSecondaryModals();
        ctx.openInventory();
      }
      return;
    }

    if (code === 'KeyM') {
      e.preventDefault();
      if (ctx.hud.isBlockingModalOpen() || ctx.paused || ctx.boonDraftModal.isOpen()) return;
      if (ctx.mapModal.isOpen()) {
        ctx.mapModal.close();
        ctx.audio.playUiClick();
        ctx.requestPointerLock();
      } else {
        closeAllSecondaryModals();
        ctx.openMap();
      }
      return;
    }

    if (code === 'KeyB') {
      e.preventDefault();
      if (ctx.hud.isBlockingModalOpen() || ctx.paused || ctx.boonDraftModal.isOpen()) return;
      if (ctx.bestiaryModal.isOpen()) {
        ctx.bestiaryModal.close();
        ctx.audio.playUiClick();
        ctx.requestPointerLock();
      } else {
        closeAllSecondaryModals();
        ctx.openBestiary();
      }
      return;
    }

    if (code === 'KeyK') {
      e.preventDefault();
      if (ctx.hud.isBlockingModalOpen() || ctx.paused || ctx.boonDraftModal.isOpen()) return;
      if (ctx.boonState.pendingDrafts > 0) {
        closeAllSecondaryModals();
        openPendingBoonDraft(ctx);
      } else {
        ctx.hud.showToast('No Cursed Boon drafts pending — level up to earn one', '#a89f8f');
      }
      return;
    }

    if (code === 'Escape' || code === 'KeyP') {
      if (ctx.boonDraftModal.isOpen()) return;
      if (ctx.npcModal.isOpen()) {
        ctx.npcModal.close();
        return;
      }
      if (ctx.inventoryModal.isOpen()) {
        ctx.inventoryModal.close();
        ctx.requestPointerLock();
        return;
      }
      if (ctx.mapModal.isOpen()) {
        ctx.mapModal.close();
        ctx.requestPointerLock();
        return;
      }
      if (ctx.bestiaryModal.isOpen()) {
        ctx.bestiaryModal.close();
        ctx.requestPointerLock();
        return;
      }
      if (ctx.paused) {
        ctx.resumeFromPause();
        return;
      }
      if (!ctx.hud.isBlockingModalOpen() && (code === 'KeyP' || !ctx.pointerLocked)) {
        ctx.openPauseMenu();
      }
      return;
    }

    if (ctx.isAnyUiBlocking()) return;

    if (code === 'Space') {
      e.preventDefault();
      ctx.player.triggerDodge(getMoveAxes(ctx.keys));
    } else if (code === 'KeyR' || code === 'AltLeft') {
      e.preventDefault();
      ctx.player.triggerJump();
    } else if (code === 'KeyE') {
      tryInteract(ctx);
    } else if (code === 'KeyQ') {
      ctx.toggleLockOn();
    } else if (code === 'KeyG') {
      castActiveSpell(ctx);
    } else if (code === 'KeyZ') {
      cycleActiveSpell(ctx);
    } else if (code === 'KeyX') {
      if (ctx.player.state.secondaryWeapon) {
        ctx.player.swapActiveWeapon();
        ctx.audio.playWeaponSwap();
        const w = ctx.player.getActiveWeapon();
        ctx.hud.showToast(`Wielding ${w.name}`, RARITY_COLORS[w.rarity]);
      }
    } else if (code === 'KeyV') {
      const fp = ctx.player.toggleFirstPerson();
      ctx.audio.playUiClick();
      ctx.hud.showToast(
        fp ? "First-Person (King's Field View)" : 'Third-Person Cursed Knight View',
        '#d4a957'
      );
    } else if (code === 'Digit1' || code === 'KeyH') {
      ctx.quickUseConsumable('crimson_draught');
    } else if (code === 'Digit2') {
      ctx.quickUseConsumable('moondew_tonic');
    } else if (code === 'Digit3') {
      ctx.quickUseConsumable('ember_resin');
    } else if (code === 'Digit4') {
      ctx.quickUseConsumable('soul_frost_oil');
    } else if (code === 'Digit5') {
      ctx.quickUseConsumable('cracked_soul_vessel');
    } else if (code === 'Digit6') {
      ctx.quickUseConsumable('homeward_ash');
    }
  };

  const onKeyUp = (e: KeyboardEvent) => {
    ctx.keys.delete(e.code);
  };

  const onBlur = () => {
    ctx.keys.clear();
    ctx.rmbHeld = false;
  };

  window.addEventListener('resize', handleResize);
  document.addEventListener('pointerlockchange', onPointerLockChange);
  ctx.canvas.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mouseup', onMouseUp);
  ctx.canvas.addEventListener('contextmenu', onContextMenu);
  window.addEventListener('mousemove', onMouseMove);
  window.addEventListener('wheel', onWheel);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);

  return () => {
    window.removeEventListener('resize', handleResize);
    document.removeEventListener('pointerlockchange', onPointerLockChange);
    ctx.canvas.removeEventListener('mousedown', onMouseDown);
    window.removeEventListener('mouseup', onMouseUp);
    ctx.canvas.removeEventListener('contextmenu', onContextMenu);
    window.removeEventListener('mousemove', onMouseMove);
    window.removeEventListener('wheel', onWheel);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onBlur);
  };
}
