import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Action,
  DX,
  DY,
  Edge,
  GameState,
  Move,
  SIZE,
  computeInfluence,
  edgeOf,
  getPiece,
  legalMoves,
  pieceAt,
  sameEdge,
  wallOptions,
} from '../../shared/game';
import { COLORS, vars } from './theme';

interface Props {
  state: GameState;
  /** 目前輪到的玩家是否由這台裝置操作 */
  canAct: boolean;
  onAction?: (a: Action) => void;
  /** 拆牆模式：只顯示需要拆牆才能到的位置 */
  breakMode?: boolean;
  className?: string;
  /** 終局數地：已經數到的格子 */
  counted?: Set<number> | null;
}

const COLS = 'ABCDEFG';
const edgeKey = (e: Edge) => e.o + e.i;
const edgeXY = (e: Edge) => (e.o === 'h' ? { x: e.i % SIZE, y: Math.floor(e.i / SIZE) } : { x: e.i % (SIZE - 1), y: Math.floor(e.i / (SIZE - 1)) });

export function Board({ state, canAct, onAction, breakMode = false, className = '', counted = null }: Props) {
  const info = useMemo(() => computeInfluence(state), [state]);
  const [sel, setSel] = useState<string | null>(null);
  const [choice, setChoice] = useState<Move[] | null>(null);
  const [mid, setMid] = useState<{ id: string; x: number; y: number } | null>(null);
  const seenSeq = useRef(state.seq);

  useEffect(() => {
    setSel(null);
    setChoice(null);
  }, [state.seq, canAct]);
  useEffect(() => setChoice(null), [breakMode, sel]);

  // 兩步的移動先停在中間格，讓棋子沿實際路徑走（圓棋會看得出轉彎）
  useLayoutEffect(() => {
    const l = state.last;
    const fresh = seenSeq.current !== state.seq;
    seenSeq.current = state.seq;
    if (fresh && l && l.type === 'move' && l.path.length === 2) {
      setMid({ id: l.pieceId, x: l.from.x + DX[l.path[0]], y: l.from.y + DY[l.path[0]] });
      const t = setTimeout(() => setMid(null), 200);
      return () => clearTimeout(t);
    }
    setMid(null);
  }, [state.seq]);

  const me = state.current;
  const moves = useMemo(() => (canAct && state.phase === 'move' ? legalMoves(state, me) : []), [state, canAct, me]);
  const movable = useMemo(() => new Set(moves.map((m) => m.pieceId)), [moves]);
  const selMoves = sel ? moves.filter((m) => m.pieceId === sel) : [];
  const shown = selMoves.filter((m) => (breakMode ? !!m.breakEdge : !m.breakEdge));
  const dests = new Map<number, Move[]>();
  for (const m of shown) {
    const k = m.y * SIZE + m.x;
    dests.set(k, [...(dests.get(k) || []), m]);
  }
  const breakTargets = new Set(shown.filter((m) => m.breakEdge).map((m) => edgeKey(m.breakEdge!)));
  const choiceEdges = new Map<string, Move>();
  for (const m of choice || []) choiceEdges.set(edgeKey(m.breakEdge!), m);

  const active = getPiece(state, state.activePiece);
  const slots = canAct && state.phase === 'wall' && active ? wallOptions(state, active) : [];
  const placing = canAct && state.phase === 'placement';
  const placingKind = placing ? state.placement[state.placementIdx]?.kind : null;

  const commit = (m: Move) => onAction?.({ type: 'move', pieceId: m.pieceId, path: m.path });

  const clickCell = (x: number, y: number) => {
    if (!canAct) return;
    if (placing) {
      if (!pieceAt(state, x, y)) onAction?.({ type: 'place', x, y });
      return;
    }
    if (state.phase !== 'move') return;
    const here = dests.get(y * SIZE + x);
    const p = pieceAt(state, x, y);
    if (p && p.id === sel && here) return commit(here[0]); // 原地不動
    if (p && p.owner === me && movable.has(p.id)) {
      // 無處可走的棋子：直接留在原地進入築牆（築牆前仍可按「重選位置」反悔）
      const own = moves.filter((m) => m.pieceId === p.id);
      if (own.length === 1 && own[0].path.length === 0) return commit(own[0]);
      return setSel(p.id === sel ? null : p.id);
    }
    if (!here) return setSel(null);
    const distinct = here.filter((m, i) => !m.breakEdge || here.findIndex((o) => o.breakEdge && sameEdge(o.breakEdge, m.breakEdge!)) === i);
    if (distinct.length > 1 && distinct.every((m) => m.breakEdge)) setChoice(distinct);
    else commit(distinct[0]);
  };

  const trailAt = (x: number, y: number) => {
    const t = state.trail;
    if (!t || state.phase === 'placement') return '';
    if (t.from.x === x && t.from.y === y) return 'from';
    if (t.to.x === x && t.to.y === y) return 'to';
    return '';
  };

  // 領地確定時由區域內依序亮起
  const order = useMemo(() => {
    const o = new Array<number>(SIZE * SIZE).fill(0);
    for (const r of info.regions) [...r.cells].sort((a, b) => a - b).forEach((c, i) => (o[c] = i));
    return o;
  }, [info]);

  const cells = [];
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      const k = y * SIZE + x;
      const owner = info.cellOwner[k];
      const lean = info.cellLean[k];
      const here = dests.get(k);
      const occupied = !!pieceAt(state, x, y);
      const clickable = canAct && ((placing && !occupied) || !!here || (state.phase === 'move' && occupied && movable.has(pieceAt(state, x, y)!.id)));
      cells.push(
        <button
          key={k}
          type="button"
          className={`cell${(x + y) % 2 ? ' alt' : ''}${clickable ? ' click' : ''}${placing && !occupied ? ' placeable ' + placingKind : ''}`}
          style={vars({ '--x': x, '--y': y, '--pc': COLORS[me] })}
          tabIndex={clickable ? 0 : -1}
          aria-label={`${COLS[x]}${y + 1}`}
          onClick={() => clickCell(x, y)}
        >
          {owner >= 0 && <span key={'t' + owner} className={`terr${counted ? (counted.has(k) ? ' counted' : ' wait') : ''}`} style={vars({ '--pc': COLORS[owner], animationDelay: `${order[k] * 28}ms` })} />}
          {owner < 0 && lean >= 0 && state.phase !== 'placement' && <span className="lean" style={vars({ '--pc': COLORS[lean] })} />}
          {trailAt(x, y) && <span className={`trail ${trailAt(x, y)}`} style={vars({ '--pc': COLORS[state.trail!.player] })} />}
          {here && <span className={`dest${here[0].breakEdge ? ' brk' : ''}${here[0].path.length === 0 ? ' stay' : ''}`} />}
        </button>,
      );
    }

  const wallEl = (o: 'h' | 'v', i: number, owner: number) => {
    const e: Edge = { o, i };
    const { x, y } = edgeXY(e);
    const k = edgeKey(e);
    const pick = choiceEdges.get(k);
    const isLast = state.last?.type === 'wall' && sameEdge(state.last.edge, e);
    return (
      <div
        key={k}
        className={`wall ${o}${breakTargets.has(k) ? ' target' : ''}${pick ? ' pick' : ''}${isLast ? ' last' : ''}`}
        style={vars({ '--x': x, '--y': y, '--wc': COLORS[owner] })}
        onClick={pick ? () => commit(pick) : undefined}
      />
    );
  };

  const studs = [];
  for (let y = 1; y < SIZE; y++) for (let x = 1; x < SIZE; x++) studs.push(<i key={`${x}-${y}`} className="stud" style={vars({ '--x': x, '--y': y })} />);

  return (
    <div className={`board-frame ${className}`}>
      {[...COLS].map((c, i) => (
        <span key={c} className="coord col" style={vars({ '--x': i })}>
          {c}
        </span>
      ))}
      {[1, 2, 3, 4, 5, 6, 7].map((n, i) => (
        <span key={n} className="coord row" style={vars({ '--y': i })}>
          {n}
        </span>
      ))}
      <div className={`grid${choice ? ' choosing' : ''}`}>
        {cells}
        {studs}
        {state.hWalls.map((o, i) => (o >= 0 ? wallEl('h', i, o) : null))}
        {state.vWalls.map((o, i) => (o >= 0 ? wallEl('v', i, o) : null))}
        {active &&
          slots.map((d) => {
            const e = edgeOf(active.x, active.y, d)!;
            const { x, y } = edgeXY(e);
            return (
              <button
                key={'s' + edgeKey(e)}
                type="button"
                className={`slot ${e.o}`}
                style={vars({ '--x': x, '--y': y, '--wc': COLORS[me] })}
                aria-label="在這裡築牆"
                onClick={() => onAction?.({ type: 'wall', dir: d })}
              />
            );
          })}
        {state.pieces.map((p) => {
          if (p.x < 0) return null;
          const at = mid && mid.id === p.id ? mid : p;
          const cls = [
            'piece',
            p.kind,
            canAct && movable.has(p.id) ? 'can' : '',
            sel === p.id ? 'sel' : '',
            state.activePiece === p.id ? 'act' : '',
          ].join(' ');
          return (
            <div key={p.id} className={cls} style={vars({ '--x': at.x, '--y': at.y, '--pc': COLORS[p.owner] })}>
              <i />
            </div>
          );
        })}
      </div>
    </div>
  );
}
