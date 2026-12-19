// One color per teammate, used the same way in every chart and card.
const PALETTE = ["#4f46e5", "#0d9488", "#d97706", "#db2777", "#0284c7", "#7c3aed", "#65a30d", "#dc2626"];

export function colorFor(index: number): string {
  return PALETTE[index % PALETTE.length];
}
