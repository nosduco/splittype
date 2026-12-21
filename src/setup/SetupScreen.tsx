import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { BoardView } from '../board/BoardView';
import type { Finger } from '../board/geometry';
import { charOfKey, shiftKeys, type Board, type KeymapData } from '../board/keymap';
import { boardFromProfile, type BoardProfile, type ProfileKey, type ShapeKind, type ShapeParams } from '../board/profile';
import { generateShape, SHAPES } from '../board/shapes';
import { CATALOG_DOWN, type Catalog } from '../board/catalog';
import { BAD_LAYOUT, largestLayout, profileFromQmk, QmkError } from '../board/qmk';
import { pressOrder } from './order';
import { guessKeys } from '../board/guess';
import { usePressCapture } from './usePressCapture';
import { StartStep } from './StartStep';
import { PRESS_INSTEAD, ViaStep, type Picked, type ViaReady } from './ViaStep';
import type { PendingVia } from '../app/KeymapContext';
import type { ViaMatch } from '../board/via';
import { ABOUT_PATH } from '../app/pages';

type Step = 'start' | 'via' | 'shape' | 'space' | 'press' | 'fingers';

export const VIA_WRONG = 'Wrong board? Find it again';
export const REPICK = 'Pick a different board';
export const CHANGE_SHAPE = 'Change the shape';
export const SPACE_PROMPT = 'Which key is your Space? Click it on the board below.';
export const SPACE_HINT = 'The other keys are guessed from where they usually sit. You can fix any of them next.';
export { PRESS_INSTEAD } from './ViaStep';
export const CHECK_TEXT = 'Check the keys and their finger colors. Click any key that looks wrong to fix it.';
export const PANEL_PRESS = 'Press the key it should type';
export const TYPES_NOTHING = 'Types nothing';

const FINGER_NAMES: [Finger, string][] = [
  ['pinky', 'Pinky'],
  ['ring', 'Ring'],
  ['middle', 'Middle'],
  ['index', 'Index'],
  ['thumb', 'Thumb'],
];

const FINGER_CYCLE: Finger[] = ['pinky', 'ring', 'middle', 'index', 'thumb'];
const LETTERS = 'abcdefghijklmnopqrstuvwxyz'.split('');

export const SILENT_KEYS = 'Layer, Fn and lighting keys send nothing to the computer. Click the lit key to skip it.';

export const LAYOUT_WARNING =
  "Your computer's keyboard layout is not US English. Typing practice works, but the app cannot tell which finger or hand slipped.";

const blank = (keys: ProfileKey[]) => keys.map((k) => ({ ...k, layers: [0] }));

/** Letters, Space and Shift that no key types on the base layer (mod-tap and layer-tap keys count by their tap). */
function missingKeys(board: Board): string[] {
  const chars = new Set(board.keys.map(charOfKey));
  return [
    ...LETTERS.filter((l) => !chars.has(l)),
    ...(chars.has(' ') ? [] : ['Space']),
    ...(shiftKeys(board).length ? [] : ['Shift']),
  ];
}

export function SetupScreen({
  initial,
  via,
  catalog,
  onDone,
  onCancel,
  onConnect,
  connectError,
  onSkip,
  osLayoutTrusted,
  onAbout,
  onFirstStep,
}: {
  /** A board already read (Vial): starts at the fingers step. */
  initial?: BoardProfile;
  /** A VIA board just connected: starts by finding its catalog entry. */
  via?: PendingVia;
  catalog: Catalog;
  onDone(p: BoardProfile): void;
  onCancel?(): void;
  /** Reads a Vial or VIA board instead of setting one up by hand. Absent without WebHID. */
  onConnect?(): void;
  connectError?: string | null;
  /** Skips setup with the standard keyboard. */
  onSkip?(): void;
  /** Opens the How it works page. Given only before any board is set up. */
  onAbout?(): void;
  /** Told on every step change whether this is the first one, where leaving loses nothing. */
  onFirstStep?(first: boolean): void;
  /** Whether the computer's keyboard layout is US; guessed boards have no presses to tell. */
  osLayoutTrusted?(): Promise<boolean>;
}) {
  const [step, setStep] = useState<Step>(via ? 'via' : initial ? 'fingers' : 'start');
  const [picked, setPicked] = useState<Picked | null>(null);
  // a VIA board: where its catalog search starts, and its read once done
  const [viaMatch, setViaMatch] = useState<{ match: ViaMatch; n: number } | null>(via ? { match: via.match, n: 0 } : null);
  const [viaRead, setViaRead] = useState<(Picked & { keymap: KeymapData; meta: BoardProfile }) | null>(null);
  const [pickError, setPickError] = useState<string | null>(null);
  const [params, setParams] = useState<ShapeParams>(initial?.shape ?? SHAPES['columns-number'].defaults);
  const [keys, setKeys] = useState<ProfileKey[]>(() => initial?.keys ?? blank(generateShape(SHAPES['columns-number'].defaults)));
  const [pos, setPos] = useState(0);
  const [mismatch, setMismatch] = useState(initial ? !initial.layoutTrusted : false);
  // the key being fixed on the check screen of a board set up by hand
  const [selected, setSelected] = useState<string | null>(null);
  // the keys came from guesses (not presses): only then does the check step offer pressing instead
  const [guessed, setGuessed] = useState(false);
  useEffect(() => setSelected(null), [step]);
  useLayoutEffect(() => onFirstStep?.(step === 'start'), [step, onFirstStep]);
  const order = useMemo(() => pressOrder(keys), [keys]);

  const posRef = useRef(0);
  const orderRef = useRef(order);
  orderRef.current = order;

  const reshape = (p: ShapeParams) => {
    setParams(p);
    setPicked(null);
    setKeys(blank(generateShape(p)));
  };

  /** Asks for Space on keys already guessed; the OS layout check stands in for the presses. */
  const toSpace = () => {
    setStep('space');
    void osLayoutTrusted?.().then((trusted) => {
      if (!trusted) setMismatch(true);
    });
  };

  /** Draws one layout of a catalog board, then asks for Space over guessed keys, or starts the press pass. */
  const drawPicked = (next: Picked, then: 'space' | 'press' = 'space') => {
    capture.reset();
    setViaRead(null);
    setPicked(next);
    const drawn = profileFromQmk(next.board, next.layout, null, true).keys;
    posRef.current = 0;
    setPos(0);
    if (then === 'space') {
      setKeys(guessKeys(drawn, null));
      toSpace();
    } else {
      setKeys(blank(drawn));
      setGuessed(false);
      setStep('press');
    }
  };

  /** The clicked key is Space; the rest stays guessed. */
  const chooseSpace = (id: string) => {
    setKeys((ks) => guessKeys(ks, id));
    setGuessed(true);
    setStep('fingers');
  };

  /** Every key pressed instead of guessed: the press pass from the first key. */
  const pressInstead = () => {
    capture.reset();
    setKeys((ks) => blank(ks));
    setGuessed(false);
    goTo(0);
    setStep('press');
  };

  // only the last board clicked counts, and only while the list is still showing
  const pickId = useRef(0);
  useEffect(() => {
    pickId.current++;
  }, [step]);

  const pickBoard = (path: string) => {
    setPickError(null);
    const id = ++pickId.current;
    catalog.board(path).then(
      (board) => pickId.current === id && drawPicked({ board, layout: largestLayout(board) }),
      (err: unknown) => pickId.current === id && setPickError(err instanceof QmkError ? BAD_LAYOUT : CATALOG_DOWN),
    );
  };

  /** The shapes start from a shape and the first key, whatever was drawn or pressed before. */
  const toShapes = () => {
    reshape(params);
    goTo(0);
    setStep('shape');
  };

  /** Back to where this board was picked: the VIA board choice, or the first screen. */
  const repick = () => setStep(via ? 'via' : 'start');

  const viaReady = (r: ViaReady) => {
    setViaRead({ board: r.board, layout: r.layout, keymap: r.keymap, meta: r.profile });
    setKeys(r.profile.keys);
    setMismatch(!r.profile.layoutTrusted);
    setStep('fingers');
  };

  /** Redraws a VIA board on another of its layouts, from the keymap already read. */
  const viaLayout = (layout: string) => {
    if (!viaRead || !via) return;
    const meta = profileFromQmk(viaRead.board, layout, viaRead.keymap, via.trusted, via.device);
    setViaRead({ ...viaRead, layout, meta });
    setKeys(meta.keys);
  };

  const wrongBoard = () => {
    if (!via) return;
    setViaRead(null);
    setViaMatch((m) => ({ match: { kind: 'search', query: via.device.productName }, n: (m?.n ?? 0) + 1 }));
    setStep('via');
  };

  const goTo = (i: number) => {
    posRef.current = i;
    setPos(i);
  };

  const record = (keycode: number) => {
    capture.reset();
    const i = posRef.current;
    const target = orderRef.current[i];
    if (!target) return;
    setKeys((ks) => ks.map((k) => (k.id === target.id ? { ...k, layers: [keycode] } : k)));
    if (i + 1 >= orderRef.current.length) setStep('fingers');
    else goTo(i + 1);
  };

  const back = () => {
    capture.reset();
    const i = posRef.current;
    if (i === 0) return;
    const prev = orderRef.current[i - 1];
    setKeys((ks) => ks.map((k) => (k.id === prev.id ? { ...k, layers: [0] } : k)));
    goTo(i - 1);
  };

  /** On the check screen, a press sets the selected key; a press that types nothing changes nothing unless meant. */
  const setSelectedCode = (keycode: number, nothing = false) => {
    if (!selected || (keycode === 0 && !nothing)) return;
    setKeys((ks) => ks.map((k) => (k.id === selected ? { ...k, layers: [keycode] } : k)));
    setSelected(null);
  };
  const capture = usePressCapture(
    step === 'press' || (step === 'fingers' && selected !== null),
    (keycode) => (step === 'press' ? record(keycode) : setSelectedCode(keycode)),
    () => setMismatch(true),
  );

  const board = useMemo(
    () => boardFromProfile({ id: 'setup', name: '', source: 'manual', keys, encoders: initial?.encoders ?? [], layoutTrusted: true }),
    [keys, initial],
  );
  const lit = step === 'press' ? board.byId.get(order[pos]?.id ?? '') : undefined;
  const chosen = step === 'fingers' && selected ? board.byId.get(selected) : undefined;
  // the Space step lights the thumb keys: Space is on one of them on most split boards
  const thumbIds = useMemo(() => new Set(keys.filter((k) => k.row === 'thumb').map((k) => k.id)), [keys]);
  const next = lit || chosen ? { key: (lit ?? chosen)!, shift: 'none' as const, layerKey: null } : null;
  // a board set up by hand (pressed or guessed) can fix any key on the check screen; read boards only fingers
  const byHand = !initial && !viaRead;
  const selectedKey = keys.find((k) => k.id === selected);
  // thumb keys look alike, so the prompt says which one: its place in its hand's row, outside to inside
  const thumbs = lit?.row === 'thumb' ? order.filter((k) => k.hand === lit.hand && k.row === 'thumb') : [];
  const thumbText =
    lit && thumbs.length
      ? `${lit.hand === 'L' ? 'Left' : 'Right'} thumb: key ${thumbs.findIndex((k) => k.id === lit.id) + 1} of ${thumbs.length}, outside to inside`
      : null;
  // layer and Fn keys never reach the page, so clicking the lit key stands in for them
  const skipIfLit = (id: string) => {
    if (id === lit?.id) record(0);
  };
  const missing = step === 'fingers' ? missingKeys(board) : [];

  const cycleFinger = (id: string) =>
    setKeys((ks) =>
      ks.map((k) => (k.id === id ? { ...k, finger: FINGER_CYCLE[(FINGER_CYCLE.indexOf(k.finger) + 1) % FINGER_CYCLE.length] } : k)),
    );

  const finish = () => {
    const { keys: _drawn, layoutTrusted: _trusted, ...meta }: BoardProfile =
      initial ??
      viaRead?.meta ??
      (picked
        ? profileFromQmk(picked.board, picked.layout, null, true)
        : { id: `manual-${Date.now().toString(36)}`, name: SHAPES[params.kind].title, source: 'manual', keys: [], encoders: [], layoutTrusted: true, shape: params });
    onDone({ ...meta, keys, layoutTrusted: !mismatch });
  };
  const layouts = picked ? Object.keys(picked.board.layouts) : [];
  const viaLayouts = viaRead ? Object.keys(viaRead.board.layouts) : [];

  const columnShape = params.kind !== 'row-split';
  const button = 'rounded border border-zinc-700 px-3 py-1 text-sm text-zinc-200 hover:border-zinc-500';
  // the one button that moves the person on: the eye lands on it after the instruction
  const primary = 'rounded bg-amber-400 px-3 py-1 text-sm font-medium text-zinc-950 hover:bg-amber-300';

  // choosing a board is a short form, so it sits in a card; the later steps draw the board and need the width
  const card = step === 'start' || step === 'via';

  return (
    <div
      className={
        card
          ? 'mx-auto mt-[8vh] w-full max-w-lg space-y-5 rounded-md border border-zinc-800 bg-zinc-900 px-6 py-5 shadow-lg motion-safe:animate-fade-in'
          : 'mx-auto max-w-4xl space-y-6'
      }
    >
      <h1 className="text-lg text-zinc-100">Set up your board</h1>
      {step === 'start' && onAbout && (
        <p className="text-sm leading-relaxed text-zinc-400">
          A typing trainer for split keyboards. It shows your own board and teaches the keys a few at a time.{' '}
          <a
            href={ABOUT_PATH + location.search}
            className="text-zinc-200 underline hover:text-zinc-100"
            onClick={(e) => {
              // a new tab or window still opens the address as usual
              if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
              e.preventDefault();
              onAbout();
            }}
          >
            How splittype works
          </a>
        </p>
      )}

      {step === 'start' && (
        <StartStep
          catalog={catalog}
          onConnect={onConnect}
          connectError={connectError}
          onPick={pickBoard}
          pickError={pickError}
          onShapes={toShapes}
          onSkip={onSkip}
        />
      )}

      {step === 'via' && via && viaMatch && (
        <ViaStep
          key={viaMatch.n}
          via={via}
          match={viaMatch.match}
          catalog={catalog}
          onReady={viaReady}
          onPress={(p) => drawPicked(p, 'press')}
          onShapes={toShapes}
        />
      )}

      {step === 'shape' && (
        <section className="space-y-4">
          <div className="space-y-2">
            {(Object.keys(SHAPES) as ShapeKind[]).map((kind) => (
              <div key={kind} className="flex items-center gap-3">
                <input
                  type="radio"
                  name="shape"
                  aria-label={SHAPES[kind].title}
                  checked={params.kind === kind}
                  onChange={() => reshape(SHAPES[kind].defaults)}
                  className="accent-amber-400"
                />
                <span className="text-zinc-200">{SHAPES[kind].title}</span>
                <span className="text-xs text-zinc-500">e.g. {SHAPES[kind].examples}</span>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-6 text-sm text-zinc-300">
            {columnShape && (
              <span className="flex items-center gap-2">
                Columns per hand
                <select
                  aria-label="Columns per hand"
                  value={params.columns}
                  onChange={(e) => reshape({ ...params, columns: Number(e.target.value) as 5 | 6 | 7 })}
                  className="rounded border border-zinc-800 bg-zinc-900 px-2 py-1"
                >
                  {[5, 6, 7].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </span>
            )}
            <span className="flex items-center gap-2">
              <input
                type="checkbox"
                aria-label="Number row"
                checked={params.numberRow}
                onChange={(e) => reshape({ ...params, numberRow: e.target.checked })}
                className="accent-amber-400"
              />
              Number row
            </span>
            {columnShape && (
              <span className="flex items-center gap-2">
                <input
                  type="checkbox"
                  aria-label="Extra bottom row"
                  checked={params.extraBottomRow}
                  onChange={(e) => reshape({ ...params, extraBottomRow: e.target.checked })}
                  className="accent-amber-400"
                />
                Extra bottom row
              </span>
            )}
            <span className="flex items-center gap-2">
              Thumb keys per hand
              <input
                type="number"
                aria-label="Thumb keys per hand"
                min={1}
                max={6}
                value={params.thumbs}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  if (Number.isInteger(n) && n >= 1 && n <= 6) reshape({ ...params, thumbs: n });
                }}
                className="w-16 rounded border border-zinc-800 bg-zinc-900 px-2 py-1"
              />
            </span>
          </div>
          <p className="text-xs text-zinc-500">Keys your shape does not draw are not coached.</p>
        </section>
      )}

      {(step === 'space' || step === 'press') && layouts.length > 1 && picked && (
        <label className="flex items-center gap-2 text-sm text-zinc-300">
          Layout
          <select
            aria-label="Layout"
            value={picked.layout}
            onChange={(e) => drawPicked({ ...picked, layout: e.target.value }, step === 'press' ? 'press' : 'space')}
            className="rounded border border-zinc-800 bg-zinc-900 px-2 py-1"
          >
            {layouts.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>
        </label>
      )}

      {step === 'space' && (
        <div className="space-y-1">
          <p className="text-base font-medium text-amber-300">{SPACE_PROMPT}</p>
          <p className="text-xs text-zinc-500">{SPACE_HINT}</p>
        </div>
      )}

      {step === 'press' && (
        <div className="space-y-1">
          <p className="text-zinc-200">
            Press the lit key ({pos + 1} of {order.length})
          </p>
          {thumbText && <p className="text-amber-300">{thumbText}</p>}
          <p className="text-xs text-zinc-500">{SILENT_KEYS}</p>
        </div>
      )}

      {step === 'fingers' && (
        // amber marks the instruction to follow now; an open panel takes that over
        <p className={selectedKey ? 'text-zinc-400' : 'text-base font-medium text-amber-300'}>
          {byHand ? CHECK_TEXT : 'Check the fingers. Click a key to change its finger.'}
        </p>
      )}
      {step === 'fingers' && selectedKey && (
        <div className="flex flex-wrap items-center gap-3 rounded border border-zinc-800 p-3 text-sm">
          <span className="text-amber-300">{PANEL_PRESS}</span>
          <button type="button" className={button} onClick={() => setSelectedCode(0, true)}>
            {TYPES_NOTHING}
          </button>
          <span className="flex items-center gap-1">
            {FINGER_NAMES.map(([finger, name]) => (
              <button
                key={finger}
                type="button"
                aria-pressed={selectedKey.finger === finger}
                className={`rounded px-2 py-1 ${selectedKey.finger === finger ? 'bg-amber-400 text-zinc-950' : 'text-zinc-300 hover:text-zinc-100'}`}
                onClick={() => setKeys((ks) => ks.map((k) => (k.id === selectedKey.id ? { ...k, finger } : k)))}
              >
                {name}
              </button>
            ))}
          </span>
          <button type="button" className={button} onClick={() => setSelected(null)}>
            Done
          </button>
        </div>
      )}
      {step === 'fingers' && viaRead && (
        <div className="flex items-center gap-6 text-sm">
          {viaLayouts.length > 1 && (
            <label className="flex items-center gap-2 text-zinc-300">
              Layout
              <select
                aria-label="Layout"
                value={viaRead.layout}
                onChange={(e) => viaLayout(e.target.value)}
                className="rounded border border-zinc-800 bg-zinc-900 px-2 py-1"
              >
                {viaLayouts.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
          )}
          <button type="button" onClick={wrongBoard} className="text-zinc-400 hover:text-zinc-200">
            {VIA_WRONG}
          </button>
        </div>
      )}

      {mismatch && step !== 'shape' && <p className="text-sm text-amber-300">{LAYOUT_WARNING}</p>}
      {missing.length > 0 && (
        <p className="text-sm text-amber-300">Not found: {missing.join(', ')}. Those letters will not be highlighted or coached.</p>
      )}

      {step !== 'start' && step !== 'via' && (
        <BoardView
          board={board}
          next={next}
          statuses={new Map()}
          hesitating={false}
          visible
          heatmap={null}
          onKeyClick={step === 'fingers' ? (byHand ? setSelected : cycleFinger) : step === 'press' ? skipIfLit : step === 'space' ? chooseSpace : undefined}
          alsoLit={step === 'space' ? thumbIds : undefined}
        />
      )}

      {(!card || onCancel) && (
        <div className="flex gap-3">
          {step === 'shape' && (
            <>
              <button type="button" className={button} onClick={repick}>
                Back
              </button>
              <button
                type="button"
                className={button}
                onClick={() => {
                  setKeys((ks) => guessKeys(ks, null));
                  toSpace();
                }}
              >
                Next
              </button>
            </>
          )}
          {step === 'press' && (
            <>
              <button type="button" className={button} onClick={() => record(0)}>
                Skip: this key types nothing
              </button>
              <button type="button" className={button} onClick={back}>
                Back
              </button>
              {picked ? (
                <button type="button" className={button} onClick={repick}>
                  {REPICK}
                </button>
              ) : (
                <button type="button" className={button} onClick={toShapes}>
                  {CHANGE_SHAPE}
                </button>
              )}
            </>
          )}
          {step === 'space' && (
            <>
              <button type="button" className={button} onClick={pressInstead}>
                {PRESS_INSTEAD}
              </button>
              <button type="button" className={button} onClick={picked ? repick : toShapes}>
                {picked ? REPICK : CHANGE_SHAPE}
              </button>
            </>
          )}
          {step === 'fingers' && (
            <button type="button" className={primary} onClick={finish}>
              Looks right
            </button>
          )}
          {step === 'fingers' && byHand && (
            <>
              {guessed && (
                <button type="button" className={button} onClick={pressInstead}>
                  {PRESS_INSTEAD}
                </button>
              )}
              <button type="button" className={button} onClick={picked ? repick : toShapes}>
                {picked ? REPICK : CHANGE_SHAPE}
              </button>
            </>
          )}
          {onCancel && (
            <button type="button" className="px-3 py-1 text-sm text-zinc-500 hover:text-zinc-300" onClick={onCancel}>
              Cancel
            </button>
          )}
        </div>
      )}
    </div>
  );
}
