import { getItemIconSvg } from '../../game/items';
import type { WeaponDef } from '../../game/types';
import { getWeaponIconSvg } from '../../game/weapons';
import { escapeHtml, hexNumberToCss } from './formatters';

export function renderWeaponSvgSafe(weapon: WeaponDef): string {
  try {
    const svg = getWeaponIconSvg(weapon);
    if (typeof svg === 'string' && svg.trim().startsWith('<svg')) {
      return svg;
    }
  } catch {
    // Fallback icon below
  }
  const stroke = escapeHtml(hexNumberToCss(weapon.accentColor));
  return `<svg viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path d="M37 7L41 11L21 31L17 27L37 7Z" stroke="${stroke}" stroke-width="2.2" fill="rgba(255,255,255,0.08)"/>
    <path d="M13 25L23 35" stroke="#c8aa74" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M16 32L10 38" stroke="#8a7048" stroke-width="3" stroke-linecap="round"/>
    <circle cx="9" cy="39" r="2.2" fill="#d8b97e"/>
  </svg>`;
}

export function renderItemSvgSafe(iconKey: string, accentColor: number): string {
  try {
    const svg = getItemIconSvg(iconKey, accentColor);
    if (typeof svg === 'string' && svg.trim().startsWith('<svg')) {
      return svg;
    }
  } catch {
    // Fallback icon below
  }
  const stroke = escapeHtml(hexNumberToCss(accentColor));
  return `<svg viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <polygon points="24,6 38,24 24,42 10,24" stroke="${stroke}" stroke-width="2.2" fill="rgba(255,255,255,0.07)"/>
    <circle cx="24" cy="24" r="5" stroke="#d8b97e" stroke-width="1.8"/>
  </svg>`;
}

export function renderKnightCrestSvg(level: number): string {
  const crownGlow = level >= 9 ? '#e8b95b' : level >= 5 ? '#c69d59' : '#9c8358';
  return `<svg class="em-inv-crest-svg" viewBox="0 0 96 108" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <defs>
      <linearGradient id="emCrestShield" x1="48" y1="8" x2="48" y2="100" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#221e26"/>
        <stop offset="60%" stop-color="#110f15"/>
        <stop offset="100%" stop-color="#09080c"/>
      </linearGradient>
      <linearGradient id="emCrestBronze" x1="12" y1="12" x2="84" y2="96" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#d8b878"/>
        <stop offset="50%" stop-color="#876b43"/>
        <stop offset="100%" stop-color="#4e3d27"/>
      </linearGradient>
    </defs>
    <path d="M16 14L80 86M80 14L16 86" stroke="#6f5c41" stroke-width="2.6" stroke-linecap="round" opacity="0.65"/>
    <path d="M13 17L21 10M83 17L75 10" stroke="#a68959" stroke-width="2.2" stroke-linecap="round" opacity="0.7"/>
    <path d="M48 8L82 20V54C82 77 67 93 48 102C29 93 14 77 14 54V20L48 8Z" fill="url(#emCrestShield)" stroke="url(#emCrestBronze)" stroke-width="2.4"/>
    <path d="M48 14L76 24V53C76 72 64 86 48 95C32 86 20 72 20 53V24L48 14Z" stroke="#5f4b30" stroke-width="1" opacity="0.75"/>
    <path d="M32 30L37 21L43 28L48 18L53 28L59 21L64 30" stroke="${crownGlow}" stroke-width="2" stroke-linejoin="round"/>
    <path d="M33 35C33 29 40 26 48 26C56 26 63 29 63 35V59C63 68 56 75 48 79C40 75 33 68 33 59V35Z" fill="#18161d" stroke="#bda06a" stroke-width="1.8"/>
    <path d="M48 26V78" stroke="#8b7047" stroke-width="1.6"/>
    <path d="M35 45H61" stroke="#08070a" stroke-width="5" stroke-linecap="round"/>
    <path d="M37 45H45M51 45H59" stroke="#e45745" stroke-width="2" stroke-linecap="round"/>
    <path d="M39 54H44M52 54H57M40 60H44M52 60H56M42 66H45M51 66H54" stroke="#7d6747" stroke-width="1.4" stroke-linecap="round"/>
    <polygon points="48,82 52,87 48,92 44,87" fill="${crownGlow}" opacity="0.85"/>
  </svg>`;
}
