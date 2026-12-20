import { Alg, Move } from 'cubing/alg';
import type { KPattern } from 'cubing/kpuzzle';
import { setTwistyDebug, TwistyPlayer } from 'cubing/twisty';
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import type { Dispatch, PointerEvent, SetStateAction } from 'react';
import { addFaceHighlight } from './faceHighlight';
import { FaceGuide } from './FaceGuide';
import {
  faceNames, findAction, isUtilityAction, readBindings, saveBindings, shortcutFromEvent,
  type Bindings, type Control, type CubeFace, type UtilityAction,
} from './cubeControls';
import { generateScramble, savePosition, type CubeMove } from './cubePosition';
import { defaultPuzzle, isPuzzleId, puzzles, type PuzzleId } from './puzzles';
import { ThemePicker } from './ThemePicker';
import { TurnHelp } from './TurnHelp';
import { TurnControls } from './TurnControls';
import { SolveConfetti, SolveTimer, type SolveAttempt } from './SolveTimer';

const defaultView = { cameraLatitude: 35, cameraLongitude: 30, cameraDistance: 6 };
const orbitHintDelay = 3000;
const highlightDuration = 2000;
const turnTimeout = 1200;
const scrambleTimeout = 15000;
const celebrationDuration = 2000;
const solvedOptions = { ignorePuzzleOrientation: true, ignoreCenterOrientation: true };

type AcceptedMove = { id: number; move: CubeMove; acceptedAt: number };

export function App({
  id, solvedPattern, initialPosition, focusViewer, loadingPuzzle, loadError, onSelectPuzzle,
  animateTurns, setAnimateTurns, showLabels, setShowLabels,
}: {
  id: PuzzleId;
  solvedPattern: KPattern;
  initialPosition: Alg;
  focusViewer: boolean;
  loadingPuzzle?: PuzzleId;
  loadError: string;
  onSelectPuzzle: (id: PuzzleId) => void;
  animateTurns: boolean;
  setAnimateTurns: Dispatch<SetStateAction<boolean>>;
  showLabels: boolean;
  setShowLabels: Dispatch<SetStateAction<boolean>>;
}) {
  const viewer = useRef<HTMLDivElement>(null);
  const player = useRef<TwistyPlayer>(null);
  const rearViewRequested = useRef(false);
  const camera = useRef({ latitude: defaultView.cameraLatitude, longitude: defaultView.cameraLongitude });
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const scrambleRequest = useRef<symbol | null>(null);
  const pendingMove = useRef<AcceptedMove | null>(null);
  const moveQueue = useRef<AcceptedMove[]>([]);
  const startAnimatedMove = useRef<((move: AcceptedMove) => void) | null>(null);
  const [algorithm, setAlgorithm] = useState(initialPosition);
  const completedMoves = useRef(algorithm);
  const [attempt, setAttempt] = useState<SolveAttempt>({ phase: 'idle' });
  const currentAttempt = useRef(attempt);
  const celebrationTimer = useRef<number | undefined>(undefined);
  const [celebrating, setCelebrating] = useState(false);
  const orbitHintTimer = useRef<number | undefined>(undefined);
  const moveID = useRef(0);
  const [turning, setTurning] = useState(false);
  const [orbiting, setOrbiting] = useState(false);
  const [scrambling, setScrambling] = useState(false);
  const [scrambleError, setScrambleError] = useState(false);
  const [recentMoves, setRecentMoves] = useState<{ id: number; move: CubeMove }[]>([]);
  const [showBack, setShowBack] = useState(false);
  const [highlightedFace, setHighlightedFace] = useState<CubeFace | null>(null);
  const [atDefaultView, setAtDefaultView] = useState(true);
  const [showOrbitHint, setShowOrbitHint] = useState(true);
  const [bindings, setBindings] = useState(readBindings);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const showGuide = atDefaultView && showLabels;
  const isHighlighting = highlightedFace !== null;
  const controlsLocked = isHighlighting || scrambling || celebrating;
  const puzzleBusy = controlsLocked || turning || orbiting || settingsOpen;
  const hasPosition = algorithm.experimentalNumChildAlgNodes() > 0;
  const position = solvedPattern.applyAlg(algorithm);
  const isSolved = position.experimentalIsSolved(solvedOptions);

  useEffect(() => {
    if (focusViewer) viewer.current?.focus({ preventScroll: true });
  }, [focusViewer]);

  const recordPosition = useCallback((next: Alg) => {
    completedMoves.current = next;
    setAlgorithm(next);
    if (id === defaultPuzzle) savePosition(next);
  }, [id]);

  const recordAttempt = useCallback((next: SolveAttempt) => {
    currentAttempt.current = next;
    setAttempt(next);
  }, []);

  const completeMoves = useCallback((moves: AcceptedMove[]) => {
    let next = completedMoves.current;
    let active = currentAttempt.current;
    for (const { id, move, acceptedAt } of moves) {
      next = next.concat(move);
      if (active.phase !== 'running' || move === 'x2' || move === 'y') continue;

      const turns = active.turns + 1;
      if (solvedPattern.applyAlg(next).experimentalIsSolved(solvedOptions)) {
        // Score the solving input without counting time spent in the animation queue.
        active = { phase: 'finished', elapsed: acceptedAt - active.startedAt, turns };
        moveQueue.current = [];
        setRecentMoves((recent) => [{ id, move }, ...recent.filter((entry) => entry.id < id)].slice(0, 3));
        if (window.matchMedia('(prefers-reduced-motion: no-preference)').matches) {
          setCelebrating(true);
          celebrationTimer.current = window.setTimeout(() => {
            celebrationTimer.current = undefined;
            setCelebrating(false);
          }, celebrationDuration);
        }
        break;
      }
      active = { ...active, turns };
    }
    if (active !== currentAttempt.current) recordAttempt(active);
    recordPosition(next);
    return next;
  }, [recordAttempt, recordPosition, solvedPattern]);

  useEffect(() => {
    setTwistyDebug({ shareAllNewRenderers: 'always' });
    const cube = new TwistyPlayer({
      puzzle: id,
      visualization: '3D',
      background: 'none',
      hintFacelets: 'none',
      controlPanel: 'none',
      viewerLink: 'none',
      experimentalDragInput: 'none',
      experimentalMovePressInput: 'none',
      ...defaultView,
      cameraLatitudeLimit: 90,
      tempoScale: 1.7,
    });
    cube.alg = completedMoves.current;
    cube.timestamp = 'end';
    player.current = cube;
    viewer.current?.appendChild(cube);

    const catchUpMove = cube.experimentalModel.catchUpMove;
    let animationStarted = false;
    let watchdog: number | undefined;

    function recoverTurns() {
      if (!pendingMove.current) return;

      // Recover accepted inputs up to the same solve boundary as normal animation.
      const moves = [pendingMove.current, ...moveQueue.current];
      pendingMove.current = null;
      moveQueue.current = [];
      animationStarted = false;
      catchUpMove.set({ move: null, amount: 0 });
      cube.alg = completeMoves(moves);
      cube.timestamp = 'end';
      setTurning(false);
    }

    function animateMove(input: AcceptedMove) {
      pendingMove.current = input;
      const { move } = input;
      animationStarted = false;
      cube.alg = completedMoves.current.concat(move);
      cube.timestamp = 'end';
      watchdog = window.setTimeout(recoverTurns, turnTimeout);
      catchUpMove.set({ move: new Move(move), amount: 0 });
    }

    startAnimatedMove.current = animateMove;
    const onAnimationChange = ({ move }: { move: object | null }) => {
      if (move) {
        animationStarted = true;
      } else if (animationStarted && pendingMove.current) {
        window.clearTimeout(watchdog);
        completeMoves([pendingMove.current]);
        animationStarted = false;
        pendingMove.current = null;
        const nextMove = moveQueue.current.shift();
        if (nextMove) animateMove(nextMove);
        else setTurning(false);
      }
    };
    catchUpMove.addFreshListener(onAnimationChange);

    return () => {
      window.clearTimeout(orbitHintTimer.current);
      window.clearTimeout(watchdog);
      window.clearTimeout(celebrationTimer.current);
      celebrationTimer.current = undefined;
      catchUpMove.removeFreshListener(onAnimationChange);
      startAnimatedMove.current = null;
      rearViewRequested.current = false;
      scrambleRequest.current = null;
      cube.remove();
      player.current = null;
    };
  }, [completeMoves, id]);

  useEffect(() => {
    const cube = player.current;
    if (!cube || (!showBack && !rearViewRequested.current)) return;

    // Removing the inset through cubing.js also disconnects the main scene's move listener.
    if (!rearViewRequested.current) {
      rearViewRequested.current = true;
      cube.backView = 'top-right';
    }

    let cancelled = false;
    let retry: number | undefined;
    async function updateRearView(attempts: number) {
      if (cancelled || !cube) return;
      const [, rear] = [...await cube.experimentalCurrentVantages()];
      if (cancelled) return;
      if (rear) {
        rear.style.display = showBack ? '' : 'none';
      } else if (attempts > 0) {
        retry = window.setTimeout(() => { void updateRearView(attempts - 1); }, 16);
      }
    }

    void cube.experimentalCurrentThreeJSPuzzleObject().then(
      () => updateRearView(90),
      (error: unknown) => { if (!cancelled) console.error('Could not initialize the rear view.', error); },
    );

    return () => {
      cancelled = true;
      window.clearTimeout(retry);
    };
  }, [showBack]);

  useEffect(() => {
    const cube = player.current;
    if (!cube || !highlightedFace) return;

    let cancelled = false;
    let removeHighlight: (() => void) | undefined;
    function clearHighlight() {
      cancelled = true;
      removeHighlight?.();
      removeHighlight = undefined;
    }
    const timer = window.setTimeout(() => {
      clearHighlight();
      setHighlightedFace(null);
    }, highlightDuration);
    void addFaceHighlight(cube, id, highlightedFace).then((remove) => {
      if (cancelled) {
        remove();
        return;
      }
      removeHighlight = remove;
    }, (error: unknown) => {
      if (cancelled) return;
      console.error('Could not highlight the face.', error);
      setHighlightedFace(null);
    });

    return () => {
      window.clearTimeout(timer);
      clearHighlight();
    };
  }, [highlightedFace, id]);

  function noteMovement() {
    setShowOrbitHint(false);
    window.clearTimeout(orbitHintTimer.current);
    orbitHintTimer.current = window.setTimeout(() => setShowOrbitHint(true), orbitHintDelay);
  }

  function turn(move: CubeMove) {
    const cube = player.current;
    if (!cube || highlightedFace || scrambleRequest.current || celebrationTimer.current !== undefined) return;
    const input = { id: ++moveID.current, move, acceptedAt: performance.now() };
    if (currentAttempt.current.phase === 'ready' && move !== 'x2' && move !== 'y') {
      recordAttempt({ phase: 'running', startedAt: input.acceptedAt, turns: 0 });
    }
    noteMovement();
    setRecentMoves((recent) => [input, ...recent].slice(0, 3));

    if (pendingMove.current) {
      moveQueue.current.push(input);
      return;
    }

    if (!animateTurns) {
      cube.alg = completeMoves([input]);
      return;
    }

    setTurning(true);
    startAnimatedMove.current?.(input);
  }

  function setView(latitude: number, longitude: number) {
    const cube = player.current;
    if (!cube || highlightedFace || scrambleRequest.current || celebrationTimer.current !== undefined) return;
    noteMovement();
    camera.current = { latitude, longitude };
    cube.cameraLatitude = latitude;
    cube.cameraLongitude = longitude;
    setAtDefaultView(latitude === defaultView.cameraLatitude && longitude === defaultView.cameraLongitude);
  }

  function startOrbit(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || drag.current || highlightedFace || scrambleRequest.current || celebrationTimer.current !== undefined) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
    setOrbiting(true);
  }

  function orbitView(event: PointerEvent<HTMLDivElement>) {
    const start = drag.current;
    if (!start || start.id !== event.pointerId || highlightedFace || celebrationTimer.current !== undefined) return;

    const size = Math.min(event.currentTarget.clientWidth, event.currentTarget.clientHeight);
    const degreesPerPixel = 180 / size;
    const latitude = camera.current.latitude + (event.clientY - start.y) * degreesPerPixel;
    const longitude = camera.current.longitude - (event.clientX - start.x) * degreesPerPixel;
    drag.current = { id: start.id, x: event.clientX, y: event.clientY };
    setView(Math.max(-90, Math.min(90, latitude)), longitude);
  }

  function endOrbit(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.id !== event.pointerId) return;
    drag.current = null;
    setOrbiting(false);
  }

  function resetView() {
    setView(defaultView.cameraLatitude, defaultView.cameraLongitude);
  }

  function toggleBackView() {
    setShowBack((backView) => !backView);
  }

  function canReplacePosition() {
    return !scrambleRequest.current && !pendingMove.current && !drag.current && !highlightedFace
      && celebrationTimer.current === undefined && !settingsOpen;
  }

  function replacePosition(cube: TwistyPlayer, next: Alg) {
    moveQueue.current = [];
    cube.alg = next;
    cube.timestamp = 'end';
    setRecentMoves([]);
    recordPosition(next);
  }

  async function scramble() {
    const cube = player.current;
    if (!cube || !canReplacePosition()) return;

    const request = Symbol();
    scrambleRequest.current = request;
    setScrambleError(false);
    setScrambling(true);
    let timeout: number | undefined;

    try {
      const next = await Promise.race([
        generateScramble(id),
        new Promise<never>((_, reject) => {
          timeout = window.setTimeout(() => reject(new Error('Scramble generation timed out.')), scrambleTimeout);
        }),
      ]);
      if (scrambleRequest.current !== request) return;
      if (solvedPattern.applyAlg(next).experimentalIsSolved(solvedOptions)) throw new Error('The scramble did not change the solved position.');
      replacePosition(cube, next);
      recordAttempt({ phase: 'ready' });
    } catch (error) {
      if (scrambleRequest.current !== request) return;
      console.error('Could not scramble the cube.', error);
      setScrambleError(true);
    } finally {
      window.clearTimeout(timeout);
      if (scrambleRequest.current === request) {
        scrambleRequest.current = null;
        setScrambling(false);
      }
    }
  }

  function resetPuzzle() {
    const cube = player.current;
    if (!cube || !canReplacePosition() || completedMoves.current.experimentalNumChildAlgNodes() === 0) return;

    setScrambleError(false);
    replacePosition(cube, new Alg());
    recordAttempt({ phase: 'idle' });
  }

  const controls: Record<UtilityAction, Control> = {
    scramble: { run: () => { void scramble(); }, disabled: puzzleBusy },
    resetPuzzle: { run: resetPuzzle, disabled: puzzleBusy || !hasPosition },
    animation: { run: () => setAnimateTurns((value) => !value), disabled: controlsLocked || turning, checked: animateTurns },
    faceArrows: { run: () => setShowLabels((value) => !value), disabled: !atDefaultView || controlsLocked, checked: showGuide },
    resetView: { run: resetView, disabled: controlsLocked },
    backView: { run: toggleBackView, disabled: controlsLocked, checked: showBack },
    rotateFront: { run: () => turn('y'), disabled: controlsLocked },
    flipCube: { run: () => turn('x2'), disabled: controlsLocked },
  };

  const onShortcut = useEffectEvent((event: KeyboardEvent) => {
    if (controlsLocked || scrambleRequest.current || celebrationTimer.current !== undefined || settingsOpen || event.defaultPrevented) return;
    const target = event.target;
    if (target instanceof HTMLElement && (target.isContentEditable || target.closest('input, textarea, [role="textbox"]'))) return;
    // Keep arrow navigation available in the native cube selector.
    if (target instanceof HTMLSelectElement && event.key.startsWith('Arrow')) return;

    const shortcut = shortcutFromEvent(event);
    const action = shortcut && findAction(bindings, shortcut);
    if (!action) return;
    event.preventDefault();

    if (isUtilityAction(action)) {
      const control = controls[action];
      if (!control.disabled) control.run();
    } else turn(action);
  });

  useEffect(() => {
    const listener = (event: KeyboardEvent) => onShortcut(event);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);

  function highlightFace(face: CubeFace) {
    if (!turning && !highlightedFace && !drag.current && !scrambleRequest.current && celebrationTimer.current === undefined) setHighlightedFace(face);
  }

  function updateBindings(next: Bindings) {
    setBindings(next);
    saveBindings(next);
  }

  const positionLabel = highlightedFace
    ? `Highlighting ${faceNames[highlightedFace]}`
    : scrambling ? 'Scrambling…' : turning ? 'Turning…' : isSolved ? 'Solved' : 'Unsolved';

  return (
    <main className="playground">
      <header className="page-header">
        <h1>Cube Lab</h1>
        <div className="header-actions" inert={isHighlighting}>
          <ThemePicker />
          <TurnHelp />
        </div>
      </header>

      <section className="stage" aria-label="Cube viewer">
        <div className="stage-header">
          <select
            className="puzzle-selector"
            aria-label="Select cube"
            value={loadingPuzzle ?? id}
            disabled={loadingPuzzle !== undefined}
            onChange={(event) => {
              const next = event.currentTarget.value;
              if (isPuzzleId(next)) onSelectPuzzle(next);
            }}
          >
            {Object.entries(puzzles).map(([value, puzzle]) => (
              <option key={value} value={value}>{puzzle.name}</option>
            ))}
          </select>
          <p className="sr-only" role="status">
            {positionLabel}
          </p>
          <SolveTimer attempt={attempt} scrambling={scrambling} />
        </div>
        <div className="cube-stage">
          <div
            className="cube-viewer"
            ref={viewer}
            tabIndex={-1}
            onPointerDown={startOrbit}
            onPointerMove={orbitView}
            onPointerUp={endOrbit}
            onPointerCancel={endOrbit}
            onLostPointerCapture={endOrbit}
          />
          {showGuide && (
            <FaceGuide
              activeFace={highlightedFace}
              centers={position.patternData.CENTERS?.pieces}
              puzzle={id}
              algorithm={algorithm}
              disabled={turning || controlsLocked}
              onHighlight={highlightFace}
            />
          )}
          <div className="move-summary">
            {recentMoves.length > 0 && (
              <ol className="recent-moves" aria-label="Recent moves, newest first">
                {recentMoves.map(({ id, move }) => (
                  <li key={id} aria-label={move === 'x2' ? 'Flip cube' : move === 'y' ? 'Rotate front' : undefined}>
                    <kbd>{move.replace("'", '′')}</kbd>
                  </li>
                ))}
              </ol>
            )}
            {attempt.phase === 'running' && (
              <p className="turn-count"><span className="sr-only">Turns: </span>{attempt.turns}</p>
            )}
          </div>
          {celebrating && <SolveConfetti />}
        </div>
        <div className="viewer-messages">
          <p className="orbit-hint" data-visible={showOrbitHint && !controlsLocked}>Drag or swipe to orbit.</p>
          {loadingPuzzle && <p role="status">Loading cube…</p>}
          {loadError && <p className="scramble-error" role="alert">{loadError}</p>}
          {scrambleError && <p className="scramble-error" role="alert">Could not scramble the cube. Reload the page to try again.</p>}
        </div>
      </section>

      <TurnControls
        bindings={bindings}
        disabled={controlsLocked}
        settingsOpen={settingsOpen}
        onSettings={() => setSettingsOpen(!settingsOpen)}
        onBindings={updateBindings}
        onTurn={turn}
        controls={controls}
      />
    </main>
  );
}
