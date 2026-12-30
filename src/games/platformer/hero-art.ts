/**
 * Procedural Minecraft-style hero figures for Peach, Daisy, Bowser and Waluigi (20x32 voxel grid drawn at
 * 4 px cells -> 80x128 canvas, displayed 124 px tall like the Mario/Luigi photo figures). Faces look at the
 * camera; the scene flips them horizontally for facing like every other sprite.
 */

export type HeroArtId = 'peach' | 'daisy' | 'bowser' | 'waluigi';

const PEACH_PALETTE: Record<string, string> = {
  K: '#24121c',
  Y: '#ffd23f',
  y: '#d9951e',
  W: '#fff3a8',
  J: '#4fb7ff',
  H: '#ffd76a',
  h: '#ffeaa6',
  S: '#ffd9bd',
  P: '#ff9db8',
  L: '#e24a78',
  E: '#2f7de0',
  e: '#1b3f8f',
  w: '#ffffff',
  g: '#d5ddf0',
  D: '#ff7fbe',
  l: '#ffa8d4',
  m: '#d95b98',
  B: '#e84a86',
  b: '#ff7aa8',
};

const PEACH_ROWS: readonly string[] = [
  '.....K.KKK.K........',
  '....KYKYKYKYK.......',
  '....KYYYJYYYK.......',
  '....KyyyyyyyK.......',
  '....KKHHHHHHKK......',
  '..KHHHHHHHHHHHHHHK..',
  '..KHHhhHHHHHHhhHHK..',
  '..KHHhHHHHHHHHhHHK..',
  '..KHHHHHHHHHHHHHHK..',
  '..KHHSWESSSSWESHHK..',
  '..KHHSWeSSSSWeSHHK..',
  '..KHHSPSSSSSSPSHHK..',
  '..KHHSSSSLLSSSSHHK..',
  '..KHHSSSSSSSSSSHHK..',
  '..KHHSSSSSSSSSSHHK..',
  '...KHHHSSSSSSHHHK...',
  '....KKHHHSSHHHKK....',
  '...KDDDDDDDDDDDDK...',
  '..KDDDlDDYYDDlDDDK..',
  '.KDDDDlDDJJDDlDDDDK.',
  'KwwKDDDDDDDDDDDDKwwK',
  'KwgKDDDDDDDDDDDDKgwK',
  '.KKKDDDDDDDDDDDDKKK.',
  '....KDDDDDDDDDDK....',
  '...KDDDDDDDDDDDDK...',
  '...KDDlDDDDDDlDDK...',
  '..KDDDlDDDDDDlDDDK..',
  '..KDDDDlDDDDlDDDDK..',
  '.KDDDDDlDDDDlDDDDDK.',
  '.KllllllllllllllllK.',
  '..KDDDDDDDDDDDmmDK..',
  '...KBBBK....KBBBK...',
  '...KbbbK....KbbbK...',
];

const DAISY_PALETTE: Record<string, string> = {
  K: '#24121c',
  Y: '#ffd23f',
  y: '#d9951e',
  T: '#fff8ec',
  t: '#19a6a6',
  R: '#7a4a24',
  r: '#a86a34',
  S: '#ffd9bd',
  P: '#ff9db8',
  L: '#e24a78',
  E: '#2f7de0',
  e: '#1b3f8f',
  W: '#ffffff',
  w: '#ffffff',
  g: '#d5ddf0',
  O: '#ff9a2e',
  o: '#ffb84d',
  F: '#ff8a1e',
  f: '#ffc25a',
};

const DAISY_ROWS: readonly string[] = [
  '.....K.KKK.K........',
  '....KYKYKYKYK.......',
  '....KYYWtWYYK.......',
  '....KyyyyyyyK.......',
  '....KKRRRRRRKK......',
  '..KRRRRRRRRRRRRRRK..',
  '..KRRRrRRRRRRrRRRK..',
  '..KRRrRRRRRRRRrRRK..',
  '..KRRRRRRRRRRRRRRK..',
  '..KRRSWESSSSWESRRK..',
  '..KRRSWeSSSSWeSRRK..',
  '..KRRSPSSSSSSPSRRK..',
  '..KRRSSSSLLSSSSRRK..',
  '..KRRSSSSSSSSSSRRK..',
  '...KRRRSSSSSSRRRK...',
  '....KKRRRSSRRRKK....',
  '...KOOOOOOOOOOOK....',
  '..KOOOoOOOOOOoOOOK..',
  '.KOOOOoOOOOOOoOOOOK.',
  'KwwKOOOOOOOOOOOOwwK.',
  'KwgKOOOOOOOOOOOOKgwK',
  '.KKKOOOOOTOOOOOOKKK.',
  '....KOOOOTTTTOOOK...',
  '...KOOOOTTYTTOOOOK..',
  '...KOOOOTTTTOOOOOK..',
  '..KOOOOOOTOOOOOOOOK.',
  '..KOOOOOOOOOOOOOOOK.',
  '.KOOOOOOOOOOOOOOOOOK',
  '.KTTTTTTTTTTTTTTTTTK',
  '...KSSSK....KSSSK...',
  '...KFFFK....KFFFK...',
  '...KfffK....KfffK...',
];


const BOWSER_PALETTE: Record<string, string> = {
  K: '#1a1208',
  C: '#fff0c0',
  c: '#d4b06a',
  S: '#fff8e0',
  R: '#e03528',
  r: '#9e2118',
  O: '#f08a24',
  o: '#ffb45a',
  d: '#bf6218',
  T: '#f7d48c',
  t: '#d6a656',
  G: '#238a3c',
  g: '#1a6b2e',
  h: '#43b358',
  B: '#231c18',
  b: '#4a3c34',
  W: '#ffffff',
  P: '#141018',
  N: '#3a1e0c',
  M: '#7a1f1f',
  F: '#fff8e8',
};

// Hulking blocky Bowser: cream horns, red mane/brows, orange face + big tan snout, dark-green spiked
// shell with cream rim/spikes at the shoulders, tan segmented belly, black spiked cuffs, clawed feet.
const BOWSER_ROWS: readonly string[] = [
  '...CC..RRRRRR..CC...',
  '..CCC.RRRRRRRR.CCC..',
  '..KCCKRRRRRRRRKCCK..',
  '..KOOOOOOOOOOOOOOK..',
  '..KORRROOOOOOORROK..',
  '..KOWPWOOOOOOWPWOK..',
  '..KOWPWOOOOOOWPWOK..',
  '..KOOOPOOOOOOPOOOK..',
  '..KOOOKKKKKKKKOOOK..',
  '..KOOTTTTTTTTTTOOK..',
  '..KOTTNTTTTTTNTTOK..',
  '..KOTTTTTTTTTTTTOK..',
  '..KOKFFMMMMMMFFKOK..',
  '..KOOKKKKKKKKKKOOK..',
  '.KGGKKOOOOOOOOKKGGK.',
  'KGGGSGKTTTTTTKGGSGGK',
  'KGgGGGKTTttTTKGGGgGK',
  'KGgSGGKTTTTTTKGGgSgK',
  'KGGGGGKOTTTTOKGGGGGK',
  'KBbSBBKOTttTOKBBbSBK',
  'KBbBBBKOTTTTOKBBbBBK',
  'KBBBBKKOTTTTOKKBBBBK',
  '.KKKK.KOOttOOK.KKKK.',
  '..KOOKKOTTTTOKKOOK..',
  '..KOOOKOTTTTOKOOOK..',
  '..KOOOOKTTTTKOOOOK..',
  '..KOOOOOKTTKOOOOOK..',
  '..KOOOOOOOOOOOOOOK..',
  '..KOOOOOKKKKOOOOOK..',
  '.KCCCCKOOOOOOKCCCCK.',
  '.KCcCKKOOOOOOKKCcCK.',
  '..KKK..KCCCCK..KKK..',
];

const WALUIGI_PALETTE: Record<string, string> = {
  K: '#17111f',
  P: '#7b3fc4',
  p: '#4e2385',
  l: '#a56ff0',
  Y: '#ffd23f',
  y: '#d9a01e',
  S: '#f4d6b8',
  s: '#d9b390',
  N: '#f49aa8',
  n: '#c96f7e',
  E: '#ffffff',
  e: '#1c1424',
  B: '#1f1826',
  b: '#2f2638',
  W: '#ffffff',
  w: '#d5ddf0',
  g: '#b9c2d8',
  M: '#241a12',
};

// Tall lanky Waluigi: purple cap with yellow inverted-L gamma emblem, dark shirt, purple overalls with
// yellow buttons, white gloves, long pale face, big pink nose, pointy ears, jagged black mustache, long
// thin legs and pointy purple/yellow shoes.
const WALUIGI_ROWS: readonly string[] = [
  '.....KKKKKKKKKK.....',
  '....KPPPPPPPPPPK....',
  '...KPPllPPPPPPPPK...',
  '...KPYYYYYYPPPPPp...',
  '...KPYPPPPPPPPPpp...',
  '..KKPPPPPPPPPPPPKK..',
  '..KppppPPPPPPPPppK..',
  '..KSSSSSSSSSSSSSSK..',
  '.KSSKSSSSSSSSSSKSSK.',
  'KSKSSSEeSSSSEeSSSKSK',
  'KSKSSSSSSSSSSSSSSKSK',
  '.KKSSSSSSSNNSSSSSKK.',
  '..KSSSSSSNNNNSSSSK..',
  '..KSKMKSSSNNSSKMKSK.',
  '..KSSKMKSSSSKMKSSK..',
  '...KSSKKKKKKKKSSK...',
  '....KKSSSSSSSSKK....',
  '...KbBBPPBBPPBBbK...',
  '..KwwKBBBBBBBBKwwK..',
  '..KwgKBBYBBYBBKgwK..',
  '..KKKKPPPPPPPPKKKK..',
  '....KPPPPPPPPPPK....',
  '....KPPSPPPPPSPK....',
  '...KPPPPPPPPPPPPK...',
  '...KPPPPPPPPPPPPK...',
  '...KPPPPKKKKPPPPK...',
  '...KPPPKK..KKPPPK...',
  '...KPPPpK..KpPPPK...',
  '...KPPPpK..KpPPPK...',
  '...KYYYK....KYYYK...',
  '..KYYyYK....KYyYYK..',
  '..KKKKK......KKKKK..',
];

export const HERO_ART: Record<HeroArtId, { rows: readonly string[]; palette: Record<string, string> }> = {
  peach: { rows: PEACH_ROWS, palette: PEACH_PALETTE },
  daisy: { rows: DAISY_ROWS, palette: DAISY_PALETTE },
  bowser: { rows: BOWSER_ROWS, palette: BOWSER_PALETTE },
  waluigi: { rows: WALUIGI_ROWS, palette: WALUIGI_PALETTE },
};

/** Canvas size of a hero texture (20 cols x 32 rows at 4 px per voxel), drawn 1:1 without smoothing. */
export const HERO_ART_CELL = 4;
export const HERO_TEX_W = 20 * HERO_ART_CELL;
export const HERO_TEX_H = 32 * HERO_ART_CELL;

/** Draws a hero grid into a 80x128 canvas context with crisp, unsmoothed voxel cells. */
export function drawHeroArt(g: CanvasRenderingContext2D, hero: HeroArtId): void {
  const { rows, palette } = HERO_ART[hero];
  const cell = HERO_ART_CELL;
  g.imageSmoothingEnabled = false;
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x += 1) {
      const color = palette[row[x]!];
      if (!color) continue;
      g.fillStyle = color;
      g.fillRect(x * cell, y * cell, cell, cell);
    }
  });
}
