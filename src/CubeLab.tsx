import { useState } from 'react';
import { Alg } from 'cubing/alg';
import type { KPattern } from 'cubing/kpuzzle';
import { App } from './App';
import { readPosition, savePosition } from './cubePosition';
import { defaultPuzzle, puzzles, type PuzzleId } from './puzzles';

export function CubeLab({ solvedPattern }: { solvedPattern: KPattern }) {
  const [session, setSession] = useState<{ id: PuzzleId; solvedPattern: KPattern; initialPosition: Alg }>(() => ({
    id: defaultPuzzle,
    solvedPattern,
    initialPosition: readPosition(),
  }));
  const [loadingPuzzle, setLoadingPuzzle] = useState<PuzzleId>();
  const [hasSwitched, setHasSwitched] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [animateTurns, setAnimateTurns] = useState(() => !matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [showLabels, setShowLabels] = useState(true);

  async function selectPuzzle(id: PuzzleId) {
    if (id === session.id || loadingPuzzle) return;
    setLoadingPuzzle(id);
    setLoadError('');
    try {
      const next = await puzzles[id].loader.kpuzzle();
      const initialPosition = new Alg();
      if (id === defaultPuzzle) savePosition(initialPosition);
      setSession({ id, solvedPattern: next.defaultPattern(), initialPosition });
      setHasSwitched(true);
    } catch (error) {
      console.error('Could not switch puzzles.', error);
      setLoadError(`Could not load the ${puzzles[id].name} cube. Try again.`);
    } finally {
      setLoadingPuzzle(undefined);
    }
  }

  return (
    <App
      key={session.id}
      {...session}
      focusViewer={hasSwitched}
      loadingPuzzle={loadingPuzzle}
      loadError={loadError}
      onSelectPuzzle={selectPuzzle}
      animateTurns={animateTurns}
      setAnimateTurns={setAnimateTurns}
      showLabels={showLabels}
      setShowLabels={setShowLabels}
    />
  );
}
