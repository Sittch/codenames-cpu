import { PORTRAITS } from './portraits.js';

// Line icons, 24 by 24, drawn with the current text colour.
const ICONS = {
  // personas
  professor: '<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11.5V16c3 3 9 3 12 0v-4.500M22 9v6"/>',
  traveler: '<circle cx="12" cy="12" r="9"/><path d="M15.800 8.200l-2.300 5.300-5.300 2.300 2.300-5.300z"/>',
  filmbuff: '<path d="M3 10h18v10H3zM3 10l-.8-3.600L19.700 3l.8 3.600zM8 5.400l2.600 3.200M13.800 4.200l2.600 3.200"/>',
  cook: '<path d="M7 13.500V20h10v-6.500M7 17h10M7 13.500a4 4 0 111.300-7.700 4 4 0 017.400 0A4 4 0 1117 13.500"/>',
  coach: '<path d="M8 4h8v6a4 4 0 01-8 0zM8 6H4c0 3 1.300 5 4.300 5M16 6h4c0 3-1.300 5-4.300 5M12 14v5M8 20h8"/>',
  dreamer: '<path d="M20 14.500A8.500 8.500 0 119.500 4 7 7 0 0020 14.500z"/><path d="M17 4v4M15 6h4"/>',
  naturalist: '<path d="M5 19C3.500 9.500 9.500 4 20 4c.5 10.500-5 16.500-15 15zM3 21L14 10"/>',
  detective: '<circle cx="10" cy="10" r="6.500"/><path d="M15 15l6 6M7 10a3 3 0 013-3"/>',
  engineer: '<circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/><path d="M12 2.500V6M12 18v3.500M2.500 12H6M18 12h3.500M5.300 5.300l2.500 2.500M16.200 16.200l2.500 2.500M5.300 18.700l2.500-2.500M16.200 7.800l2.500-2.500"/>',
  stargazer: '<circle cx="12" cy="12" r="5.500"/><path d="M7 14.300c-3.200 2-5.300 3.700-4.800 4.600.8 1.300 6.500-1 12.600-4.700s10.500-7.700 9.700-9c-.5-.9-3.300-.2-6.900 1.400" transform="translate(-1.300 0)"/>',
  medic: '<path d="M9 4h6v5h5v6h-5v5H9v-5H4V9h5z"/>',
  sailor: '<circle cx="12" cy="5" r="2.300"/><path d="M12 7.300V21M8 11h8M4 13c0 5 4 8 8 8s8-3 8-8"/>',
  general: '<path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z"/><path d="M8 11l4-3 4 3M8 15l4-3 4 3"/>',
  banker: '<ellipse cx="12" cy="6" rx="7.500" ry="3"/><path d="M4.500 6v6c0 1.700 3.300 3 7.500 3s7.500-1.300 7.500-3V6M4.500 12v6c0 1.700 3.300 3 7.500 3s7.500-1.300 7.500-3v-6"/>',
  artist: '<path d="M12 3a9 9 0 100 18c2 0 2.200-1.700 1.300-3s0-3 1.700-3h3c2 0 3-1.300 3-3 0-5-4-9-9-9z"/><path d="M7.500 12h.01M9.500 7.500h.01M14.500 7.500h.01"/>',
  gamer: '<path d="M7 7h10a5 5 0 015 5c0 6.500-4 6-6 3H8c-2 3-6 3.500-6-3a5 5 0 015-5zM7.500 9.500v4M5.500 11.500h4M15.500 12.500h.01M18 10.500h.01"/>',
  kid: '<path d="M12 2.500a6 6 0 016 6.200c0 4-3 7.300-6 7.300s-6-3.300-6-7.300a6 6 0 016-6.200zM12 16c-2.500 2 2.500 3.500 0 6M9 8a3 3 0 012.500-2.500"/>',
  literalist: '<path d="M4 5c3-1 6-.8 8 1 2-1.800 5-2 8-1v14c-3-1-6-.8-8 1-2-1.800-5-2-8-1zM12 6v14"/>',
  // people and setups
  person: '<circle cx="12" cy="8" r="4"/><path d="M4.500 21c0-5 3.500-7 7.500-7s7.500 2 7.500 7"/>',
  any: '<rect x="4" y="4" width="16" height="16" rx="3.500"/><path d="M8.500 8.500h.01M15.500 8.500h.01M12 12h.01M8.500 15.500h.01M15.500 15.500h.01"/>',
  guess: '<path d="M4 4h9v7M4 4v13h5M12 12l9 3.500-4 1.500-1.500 4z"/>',
  spy: '<path d="M4 4h16v11h-8l-5 5v-5H4zM8 9.500h8"/>',
  partner: '<circle cx="8.500" cy="8.500" r="3.500"/><path d="M2 20c0-4.500 3-6 6.500-6s6.500 1.500 6.500 6M16 5a3.500 3.500 0 010 7M18 14.500c2.500.6 4 2.300 4 5.500"/>',
  group: '<circle cx="12" cy="7" r="3"/><circle cx="4.800" cy="10" r="2.200"/><circle cx="19.200" cy="10" r="2.200"/><path d="M6.500 20c0-4.500 2.500-6 5.500-6s5.500 1.500 5.500 6M1.500 18c0-2.500 1-4 3-4M22.500 18c0-2.500-1-4-3-4"/>',
  coop: '<path d="M3 5h9v7H8l-3 3v-3H3zM14 9h7v7h-2v3l-3-3h-4v-2"/>',
  duel: '<path d="M4 4l12 12M13.500 18.500l5-5M16.500 16.500L20 20M20 4L8 16M10.500 18.500l-5-5M7.500 16.500L4 20"/>',
  spies: '<path d="M3 4h10v7H8l-3 3v-3H3zM21 10v7h-2v3l-3-3h-5v-3"/>',
  watch: '<path d="M2 12c3-5 6.300-7 10-7s7 2 10 7c-3 5-6.300 7-10 7s-7-2-10-7z"/><circle cx="12" cy="12" r="3"/>',
  full: '<rect x="7" y="7" width="10" height="10" rx="2"/><path d="M10 3h4M10 21h4M3 10v4M21 10v4"/>',
  online: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 2.500 4 5.500 4 9s-1 6.500-4 9c-3-2.500-4-5.500-4-9s1-6.500 4-9z"/>',
  custom: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
};

export const icon = (id) => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${ICONS[id] ?? ICONS.any}</svg>`;
/** A CPU player's face in the colours of its team, or an icon for anyone else. */
export const badge = (id, team = '') => (Object.hasOwn(PORTRAITS, id)
  ? `<span class="badge face ${team}"><svg viewBox="20 3 80 80" aria-hidden="true">${PORTRAITS[id]}</svg></span>`
  : `<span class="badge">${icon(id)}</span>`);
