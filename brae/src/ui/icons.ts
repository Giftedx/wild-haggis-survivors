/** Small drawings for the cards, in the flat style of map symbols. */
import type { BargainKey, BreedId, CardKey } from '../sim/data.ts';

const INK = '#2b2028';
const s = (body: string): string => `<svg viewBox="0 0 48 48" aria-hidden="true" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" fill="none">${body}</svg>`;

export const ICONS: Record<CardKey, string> = {
  thistle: s('<path d="M24 27v17M24 38c-6 0-9-3-10-7M24 41c5-1 8-4 9-8" stroke="#3f7a3a" stroke-width="3.4"/><path d="M15 17 11 6l7 5 2-8 4 8 4-8 2 8 7-5-4 11z" fill="#a04bc8"/><path d="M14 20c0-4 20-4 20 0 0 7-4 11-10 11s-10-4-10-11z" fill="#6fae4a"/><path d="m17 21 4 4m2-6 4 5m1-5 3 4"/>'),
  pipes: s('<path d="M20 22 13 4M26 20 25 3M31 21l6-15" stroke="#5a3418" stroke-width="4.4"/><path d="M10 28c0-9 26-13 29-3 2 9-8 17-17 17-7 0-12-6-12-14z" fill="#b3123f"/><path d="M14 23c4 6 12 12 20 14M22 19c3 6 9 11 16 12M11 31c8-2 18-8 23-13" stroke="#ffd36b" stroke-width="1.6"/><path d="M14 38 7 45" stroke="#5a3418" stroke-width="4"/>'),
  caber: s('<path d="M7 33 34 8l7 7-27 25z" fill="#a8703e"/><ellipse cx="37.5" cy="11.5" rx="4.2" ry="5.2" transform="rotate(-45 37.5 11.5)" fill="#e8c48c"/><path d="m14 32 13-12M18 34l9-8"/><path d="M5 22c2-7 7-12 14-14M43 27c-2 7-7 12-14 14" stroke="#c77b3b"/>'),
  whisky: s('<path d="M20 5h8v9c5 3 7 6 7 12v14a3 3 0 0 1-3 3H16a3 3 0 0 1-3-3V26c0-6 2-9 7-12z" fill="#e8a02c"/><path d="M13 26h22v11H13z" fill="#f6efdc"/><path d="M24 35c-4 0-5-4-2-7 0 2 2 2 2-1 4 3 5 8 0 8z" fill="#e4502a" stroke="none"/><path d="M20 9h8"/>'),
  claymore: s('<path d="M42 5 19 25l4 4L43 8z" fill="#dfe7f2"/><path d="m13 23 12 12" stroke="#c8962c" stroke-width="5"/><path d="M17 31 8 40" stroke="#6a3420" stroke-width="4.6"/><circle cx="7" cy="41" r="3" fill="#ffc840"/><path d="M12 14A18 18 0 0 1 24 7M36 31a18 18 0 0 1-9 9" stroke="#4a7090"/>'),
  shinty: s('<path d="M36 4 17 31c-4 6-11 6-12 1-1-4 4-6 7-3" stroke="#a8703e" stroke-width="5.4"/><path d="M36 4 17 31c-4 6-11 6-12 1-1-4 4-6 7-3" stroke="#e0b070" stroke-width="2"/><path d="m35 5-5 7" stroke="#b3123f" stroke-width="6"/><circle cx="34" cy="34" r="8" fill="#f8f0dc"/><path d="M28 30c4 2 8 6 8 11M33 26c4 2 7 6 8 10" stroke="#b3123f" stroke-width="1.8"/><path d="M20 40h5M18 35h4" stroke="#c77b3b"/>'),
  collie: s('<path d="M11 21 9 6l10 6h10l10-6-2 15c0 12-6 21-13 21S11 33 11 21z" fill="#2b2830"/><path d="M21 12h6l1 12c5 3 6 9 3 14-2 3-4 4-7 4s-5-1-7-4c-3-5-2-11 3-14z" fill="#f8f4ec" stroke="none"/><path d="M11 21 9 6l10 6h10l10-6-2 15c0 12-6 21-13 21S11 33 11 21z"/><path d="M17 22h.1M31 22h.1" stroke="#ffc840" stroke-width="5"/><path d="M21 31h6l-3 3zM24 34v3" fill="#2b2028"/><path d="M24 38c3 0 4 2 3 5h-4z" fill="#ff7a88" stroke-width="1.6"/>'),
  oatcakes: s('<circle cx="19" cy="28" r="14" fill="#c98f4c"/><circle cx="29" cy="21" r="14" fill="#e2b06c"/><path d="M29 7v28M15 21h28" stroke-width="1.8"/><path d="M22 14h.1M36 15h.1M22 28h.1M36 28h.1M33 24h.1" stroke-width="3"/>'),
  boots: s('<path d="M14 6h15v20l12 6c2 1 3 3 3 6H11c0-8 3-10 3-18z" fill="#7a4526"/><path d="M10 38h35v4H10z" fill="#2b2028"/><path d="M21 12h8M21 18h8M22 24h7" stroke="#ffd36b"/>'),
  shortleg: s('<path d="M4 42 44 17v25z" fill="#8a9a45"/><ellipse cx="24" cy="15" rx="14" ry="9.5" transform="rotate(-6 24 15)" fill="#c07e2e"/><path d="M15 23v12M33 22v3" stroke="#5a3418" stroke-width="4.6"/><path d="M39 5c3 4 3 8 1 12" stroke="#c77b3b"/>'),
  dram: s('<path d="M11 9h26l-3 30a3 3 0 0 1-3 3H17a3 3 0 0 1-3-3z" fill="#eef4f6"/><path d="M13 23h22l-2 16H15z" fill="#e8a02c" stroke="none"/><path d="M11 9h26l-3 30a3 3 0 0 1-3 3H17a3 3 0 0 1-3-3z"/><path d="M20 28h7v7h-7z" fill="#fff4d0" stroke-width="1.6"/>'),
  sporran: s('<path d="M8 12c8-8 24-8 32 0" stroke="#5a5a62"/><path d="M12 16h24c4 8 3 20-5 25-4 3-10 3-14 0-8-5-9-17-5-25z" fill="#8a5a30"/><path d="M12 16h24c0 9-5 12-12 12S12 25 12 16z" fill="#4a2e18"/><circle cx="24" cy="25" r="2.6" fill="#ffc840"/><path d="M17 33v7M24 34v8M31 33v7" stroke="#f6efdc" stroke-width="3"/>'),
  tweed: s('<path d="m16 6-10 7 4 10 5-2v21h18V21l5 2 4-10-10-7c-2 5-14 5-16 0z" fill="#8d8a52"/><path d="m16 6 8 16 8-16M24 22v20" /><path d="M15 28h18M15 35h18M19 20v22M29 20v22" stroke="#c77b3b" stroke-width="1.4"/>'),
  kiltpin: s('<path d="M13 8h22l7 32H6z" fill="#2f5f9a"/><path d="M10 23h28M8 32h32M19 8l-3 32M29 8l3 32" stroke="#ffd36b" stroke-width="1.7"/><path d="M8 8h32" stroke-width="4"/><path d="M33 15v11" stroke="#eef4f6" stroke-width="3"/>'),
  lungs: s('<path d="M18 26C10 22 6 15 7 6M18 26c6-3 8-6 8-6M12 19c-4 0-7-2-8-5M30 26c8-4 12-11 11-20M36 19c4 0 7-2 8-5" stroke="#8a5a30" stroke-width="3.6"/><path d="M17 27c2-4 12-4 14 0l-3 14c-1 3-7 3-8 0z" fill="#b06a34"/><path d="M21 31h.1M27 31h.1" stroke-width="3.6"/><path d="M22 40h4" stroke-width="3.6"/>'),
};
/** What the standing stones have to offer. */
export const BARGAIN_ICONS: Record<BargainKey, string> = {
  stone: s('<path d="M12 43c-2-14 0-31 7-38 6-3 12-1 14 6 4 10 5 22 3 32z" fill="#9aa39c"/><path d="M24 33c-5-4-8-7-8-11 0-5 6-6 8-2 2-4 8-3 8 2 0 4-3 7-8 11z" fill="#c41350"/><path d="M6 43h36"/>'),
  fey: s('<path d="M24 4c8 11 13 18 13 26a13 13 0 0 1-26 0C11 22 16 15 24 4z" fill="#3fb39a"/><path d="M18 30c0 4 3 7 7 7" stroke="#e8fff6" stroke-width="3"/><path d="M39 6v8M35 10h8M7 12v6M4 15h6" stroke="#1d6f63"/>'),
  wind: s('<path d="M5 17h25c7 0 7-10 0-10-4 0-5 3-4 5M5 25h34c7 0 6 10 0 10-4 0-5-3-4-5M5 33h18c6 0 6 9 0 9-3 0-4-2-4-4" stroke="#1d6f63" stroke-width="4"/>'),
  hunt: s('<path d="M7 9c-1 15 10 27 24 26l3 6 6-7-6-3C24 28 19 18 19 8z" fill="#c8962c"/><path d="m7 9 12-1M12 24l9-6M20 32l5-8" stroke="#6a3420"/><path d="M35 7v6M43 13h-6M41 5l-4 5" stroke="#c41350"/>'),
  leave: s('<path d="M8 41c12-3 4-13 15-17 8-3 6-10 17-15" stroke="#8a5a30" stroke-width="5" stroke-dasharray="1 9"/><path d="m31 7 10 1-3 10" stroke="#8a5a30" stroke-width="4"/>'),
};
/** Bread, and something between it. */
export const PIECE_ICON = s('<path d="M7 31 24 9l17 22z" fill="#f2dfae"/><path d="M6 32h36v5H6z" fill="#b8502c"/><path d="M6 37h36v5H6z" fill="#f2dfae"/>');
export const CAIRN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 21h16l-2.5-5h-11zM7.5 14.5h9L15 10H9zM10 8.5h4L12 4z"/></svg>';

const COAT: Record<BreedId, [string, string, string]> = {
  classic: ['#c07e2e', '#1f4fa8', '#e9e2d2'], runner: ['#c4552a', '#2f7a4a', '#f4d35e'], belly: ['#6c7480', '#8f1d2c', '#b8bec6'], widdershins: ['#e2d3ac', '#6a2f8f', '#e9e2d2'], drookit: ['#6a9ca0', '#f2c21e', '#d9a010'], ceilidh: ['#c4667e', '#12695a', '#f4d35e'],
};
/** Each haggis from the front. His right is on your left, so that is where the common one's short legs are. */
export function portrait(b: BreedId, { gold, feather }: { gold: boolean; feather: boolean }): string {
  const [fur, hat, band] = COAT[b];
  const [rx, ry] = b === 'belly' ? [19, 14] : b === 'runner' ? [13, 11] : [16, 12.5];
  const flip = b === 'widdershins' ? ' transform="matrix(-1 0 0 1 48 0)"' : '';
  const down = b === 'runner' ? 46 : 44;
  return `<svg viewBox="0 0 48 48" aria-hidden="true" stroke="${INK}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><g${flip}><path d="M16 34v4M32 32v${down - 34}" stroke-width="5"/><ellipse cx="24" cy="27" rx="${rx}" ry="${ry}" fill="${fur}"/><path d="M12 16c4 3 20 3 24-1" stroke="${band}" stroke-width="4"/><ellipse cx="24" cy="11.5" rx="14.5" ry="5.6" fill="${hat}" transform="rotate(-5 24 11.5)"/>${feather ? '<path d="M35 10c3-1 7-5 7-9-5 1-8 4-9 8z" fill="#8a4a1e" stroke-width="1.6"/>' : ''}${b === 'drookit' ? '<path d="M12 45h8M28 45h8" stroke="#f08a2c" stroke-width="4"/>' : ''}<circle cx="24" cy="5" r="3.4" fill="${gold ? '#ffc030' : '#e8283f'}"/></g><circle cx="18.5" cy="23" r="4.6" fill="#fff"/><circle cx="29.5" cy="23" r="4.6" fill="#fff"/><path d="M19.3 23.6h.1M28.7 23.6h.1" stroke-width="4.6"/><ellipse cx="24" cy="30.5" rx="4" ry="2.8" fill="#e8927c"/></svg>`;
}
export const LOCK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10V7.5a5 5 0 0 1 10 0V10h2v11H5V10zm2.5 0h5V7.5a2.5 2.5 0 0 0-5 0z" fill-rule="evenodd"/></svg>';
export const TICK_MARK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 13 5 5 9-12" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
export const WORM_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5c3-3 8-2 8 2 0 3-2 4-2 7h2c0-6 7-6 7 0h2c0-3 1-4 3-5v9H2v-3h3c0-4 2-5 2-7-1 1-3 1-5 0zm3 .2v1.6h1.6V5.2z" fill-rule="evenodd"/><path d="M1 20h22v2H1z"/></svg>';
export const CRONE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2c4 0 6 3 6 7 0 2-1 3-1 4l3 9H4l3-9c0-1-1-2-1-4 0-4 2-7 6-7zm0 4c-2 0-3 1.5-3 3.5S10.5 13 12 13s3-1.5 3-3.5S14 6 12 6zm0 2a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3z" fill-rule="evenodd"/></svg>';
