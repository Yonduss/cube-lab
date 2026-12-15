import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { CubeLab } from './CubeLab';
import { defaultPuzzle, puzzles } from './puzzles';
import './styles.css';

const root = createRoot(document.getElementById('root')!);

root.render(<p className="startup-message" role="status">Loading cube…</p>);

void puzzles[defaultPuzzle].loader.kpuzzle().then(
  (puzzle) => {
    root.render(
      <StrictMode>
        <CubeLab solvedPattern={puzzle.defaultPattern()} />
      </StrictMode>,
    );
  },
  (error: unknown) => {
    console.error('Could not load the cube.', error);
    root.render(<p className="startup-message" role="alert">Could not load the cube. Reload to try again.</p>);
  },
);
