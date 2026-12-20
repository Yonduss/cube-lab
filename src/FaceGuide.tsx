import { Move, type Alg } from 'cubing/alg';
import { faceNames, type CubeFace } from './cubeControls';
import type { PuzzleId } from './puzzles';

const hiddenFaces = new Set<CubeFace>(['L', 'B', 'D']);

// The cubing.js 3×3 center orbit uses the order U, L, F, R, B, D.
const faceColors = ['white', 'orange', 'green', 'red', 'blue', 'yellow'];

function orientedFaceColors(algorithm: Alg) {
  let colors = faceColors;
  // A 2×2 has no centers. Track its reference colors through whole-cube turns.
  for (const node of algorithm.childAlgNodes()) {
    if (!(node instanceof Move)) continue;
    if (node.family === 'x' && Math.abs(node.amount) === 2) {
      colors = [colors[5], colors[1], colors[4], colors[3], colors[2], colors[0]];
    } else if (node.family === 'y' && node.amount === 1) {
      colors = [colors[0], colors[2], colors[3], colors[4], colors[1], colors[5]];
    }
  }
  return colors;
}

export function FaceGuide({ activeFace, centers, puzzle, algorithm, disabled, onHighlight }: {
  activeFace: CubeFace | null;
  centers?: number[];
  puzzle: PuzzleId;
  algorithm: Alg;
  disabled: boolean;
  onHighlight: (face: CubeFace) => void;
}) {
  const colors = centers ? centers.map((center) => faceColors[center]) : orientedFaceColors(algorithm);

  return (
    <div className="face-guide" data-puzzle={puzzle} role="group" aria-label="Face directions">
      {faces.map(([letter, arrow, center]) => (
        <span className={`face-marker face-marker-${letter.toLowerCase()}`} key={letter}>
          <button
            type="button"
            className={hiddenFaces.has(letter) ? 'face-marker-hidden' : undefined}
            aria-label={`Highlight ${faceNames[letter]} face (${letter})`}
            aria-disabled={disabled}
            tabIndex={disabled && activeFace !== letter ? -1 : undefined}
            data-active={activeFace === letter}
            data-color={colors[center]}
            onClick={() => { if (!disabled) onHighlight(letter); }}
          >
            {letter}
          </button>
          <span aria-hidden="true">{arrow}</span>
        </span>
      ))}
    </div>
  );
}

const faces = [
  ['U', '↓', 0], ['F', '→', 2], ['R', '←', 3], ['L', '↘', 1], ['B', '↙', 4], ['D', '↑', 5],
] as const;
