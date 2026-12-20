import { cube2x2x2, cube3x3x3 } from 'cubing/puzzles';

export const defaultPuzzle = '3x3x3';

export const puzzles = {
  '3x3x3': { name: '3 × 3 × 3', layers: 3, event: '333', loader: cube3x3x3 },
  '2x2x2': { name: '2 × 2 × 2', layers: 2, event: '222', loader: cube2x2x2 },
} as const;

export type PuzzleId = keyof typeof puzzles;

export function isPuzzleId(value: string): value is PuzzleId {
  return Object.hasOwn(puzzles, value);
}
