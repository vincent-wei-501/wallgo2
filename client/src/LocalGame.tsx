import { useCallback, useEffect, useRef, useState } from 'react';
import { Action, GameState, applyAction, createGame } from '../../shared/game';
import { Difficulty, chooseActions } from '../../shared/ai';
import { GameView, Seat } from './GameView';

export interface LocalSeat {
  name: string;
  ai: Difficulty | null;
}

const DIFF_LABEL: Record<Difficulty, string> = { easy: '簡單', normal: '普通', hard: '困難' };

export function LocalGame({ seats, onExit }: { seats: LocalSeat[]; onExit: () => void }) {
  const [state, setState] = useState<GameState>(() => createGame(seats.length));
  const plan = useRef<Action[]>([]);
  const live = useRef(state);
  live.current = state;

  const act = useCallback((a: Action) => {
    const s = live.current;
    const r = applyAction(s, s.current, a);
    if (r.ok) setState(r.state);
    return r.ok;
  }, []);

  // AI 回合：先算好整個回合（移動＋築牆），再一步一步演出來
  const aiTurn = state.phase !== 'over' && seats[state.current].ai;
  useEffect(() => {
    if (!aiTurn) return;
    const delay = state.phase === 'wall' ? 520 : state.phase === 'placement' ? 600 : 750;
    const t = setTimeout(() => {
      const s = live.current;
      if (!plan.current.length) plan.current = chooseActions(s, s.current, aiTurn);
      const next = plan.current.shift();
      if (!next || !act(next)) plan.current = [];
    }, delay);
    return () => clearTimeout(t);
  }, [state, aiTurn, act]);

  const restart = () => {
    plan.current = [];
    setState(createGame(seats.length));
  };

  const view: Seat[] = seats.map((s) => ({ name: s.name, tag: s.ai ? `電腦 ${DIFF_LABEL[s.ai]}` : undefined }));
  return <GameView state={state} seats={view} canAct={!aiTurn && state.phase !== 'over'} onAction={act} onExit={onExit} onRestart={restart} />;
}
