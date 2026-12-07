// Checks of drawn pages (the bill's, specs/own-bill.md, and the reports', specs/durga-report-plan.md):
// every mark on the paper, nothing covering anything else, nothing crossed out by a line.
import { FRAME, type Op, type Sheet, type TextOp } from '@/lib/sheet';

export const texts = (sheet: Sheet): TextOp[] => sheet.ops.filter((op): op is TextOp => op.kind === 'text');
/** Not read: the Vel, and the word across a cancelled bill, are behind everything. */
export const read = (sheet: Sheet): TextOp[] => texts(sheet).filter((op) => op.ink !== 'blush' && op.ink !== 'white');
export const said = (sheets: readonly Sheet[]): string => sheets.map((sheet) => read(sheet).map((op) => op.text).join(' ')).join(' ');
export const times = (sheets: readonly Sheet[], what: string): number => said(sheets).split(what).length - 1;

export interface Rect { left: number; right: number; top: number; bottom: number }
export const rect = (op: TextOp): Rect => (op.up
  ? { left: op.x - op.size * 0.72, right: op.x + op.size * 0.2, top: op.y - op.width, bottom: op.y }
  : { left: op.x, right: op.x + op.width, top: op.y - op.size * 0.72, bottom: op.y + op.size * 0.2 });
export const corners = (op: Extract<Op, { kind: 'path' }>): Rect => {
  const numbers = op.d.flatMap(([, ...values]) => values as number[]);
  const xs = numbers.filter((_, i) => i % 2 === 0);
  const ys = numbers.filter((_, i) => i % 2 === 1);
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
};

export function problems(sheet: Sheet): string[] {
  const found: string[] = [];
  const near = 0.02;
  const inside = (r: Rect, what: string): void => {
    if (r.left < -near || r.right > FRAME.width + near || r.top < -near || r.bottom > FRAME.height + near) found.push(`off the paper: ${what}`);
  };
  for (const op of sheet.ops) {
    if (op.kind === 'text') inside(rect(op), op.text);
    else if (op.kind === 'path') inside(corners(op), 'a shape');
    else inside({ left: Math.min(op.x1, op.x2), right: Math.max(op.x1, op.x2), top: Math.min(op.y1, op.y2), bottom: Math.max(op.y1, op.y2) }, 'a line');
  }
  const words = read(sheet).map((op) => ({ text: op.text, ...rect(op) }));
  for (const [i, a] of words.entries()) {
    for (const b of words.slice(i + 1)) {
      if (a.left < b.right - near && b.left < a.right - near && a.top < b.bottom - near && b.top < a.bottom - near) found.push(`“${a.text}” covers “${b.text}”`);
    }
  }
  // Edges of boxes and drawn lines. The gear and the Vel are not ruled lines.
  const edges: { x1: number; y1: number; x2: number; y2: number }[] = [];
  for (const op of sheet.ops) {
    if (op.kind === 'line') edges.push(op);
    if (op.kind === 'path' && op.stroke === 'ink') {
      const { left, right, top, bottom } = corners(op);
      edges.push({ x1: left, y1: top, x2: left, y2: bottom }, { x1: right, y1: top, x2: right, y2: bottom }, { x1: left, y1: top, x2: right, y2: top }, { x1: left, y1: bottom, x2: right, y2: bottom });
    }
  }
  for (const word of words) {
    for (const edge of edges) {
      const [x1, x2] = [Math.min(edge.x1, edge.x2), Math.max(edge.x1, edge.x2)];
      const [y1, y2] = [Math.min(edge.y1, edge.y2), Math.max(edge.y1, edge.y2)];
      if (x1 < word.right - near && x2 > word.left + near && y1 < word.bottom - near && y2 > word.top + near) found.push(`a line through “${word.text}”`);
    }
  }
  return [...new Set(found)];
}
