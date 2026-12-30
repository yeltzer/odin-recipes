// Bottle sizes in words people know, for wherever a magnum or a half bottle
// could be mistaken for an ordinary one.
// Pure: runs under Node for the tests (tests/sizes.test.mjs).

const NAMES = { 187: 'Quarter bottle', 375: 'Half bottle', 1500: 'Magnum', 3000: 'Double magnum', 6000: 'Imperial' };
const volume = (ml) => (ml >= 1000 ? `${ml / 1000} L` : `${ml} ml`);

/** "Magnum (1.5 L)", "Half bottle (375 ml)", "620 ml bottle"; '' for an ordinary 750 ml bottle or no size. */
export function sizeLabel(ml) {
  const n = Math.round(Number(ml) || 0);
  if (!(n > 0) || n === 750) return '';
  return NAMES[n] ? `${NAMES[n]} (${volume(n)})` : `${volume(n)} bottle`;
}

/**
 * The size of the bottles in a history entry, in ml: as logged, else (older
 * entries) the wine's if it still exists, else 0 for not known.
 */
export const entrySize = (entry, wine) => Number(entry?.sizeMl) || (wine ? Number(wine.sizeMl) || 750 : 0);
