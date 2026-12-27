/**
 * Procedural Minecraft-style hero figures for Peach and Daisy (20x32 voxel grid drawn at 4 px cells ->
 * 80x128 canvas, displayed 124 px tall like the Mario/Luigi photo figures). Faces look at the camera;
 * the scene flips them horizontally for facing like every other sprite.
 */

export type HeroArtId = 'peach' | 'daisy';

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

export const HERO_ART: Record<HeroArtId, { rows: readonly string[]; palette: Record<string, string> }> = {
  peach: { rows: PEACH_ROWS, palette: PEACH_PALETTE },
  daisy: { rows: DAISY_ROWS, palette: DAISY_PALETTE },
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
