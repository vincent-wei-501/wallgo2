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
  // 保留每一步之後的局面：用來悔棋與回放
  const [hist, setHist] = useState<GameState[]>(() => [createGame(seats.length)]);
  const state = hist[hist.length - 1];
  const plan = useRef<Action[]>([]);
  const live = useRef(state);
  live.current = state;

  const act = useCallback((a: Action) => {
    const s = live.current;
    const r = applyAction(s, s.current, a);
    if (r.ok) setHist((h) => [...h, r.state]);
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

  // 悔棋：回到上一次「輪到真人、還沒動」的局面
  let undoTo = -1;
  for (let i = hist.length - 2; i >= 0; i--) {
    const st = hist[i];
    if (!seats[st.current].ai && (st.phase === 'move' || st.phase === 'placement')) {
      undoTo = i;
      break;
    }
  }
  const undo = () => {
    plan.current = [];
    setHist((h) => h.slice(0, undoTo + 1));
  };
  const restart = () => {
    plan.current = [];
    setHist([createGame(seats.length)]);
  };

  const view: Seat[] = seats.map((s) => ({ name: s.name, tag: s.ai ? `電腦 ${DIFF_LABEL[s.ai]}` : undefined }));
  return (
    <GameView
      state={state}
      seats={view}
      canAct={!aiTurn && state.phase !== 'over'}
      onAction={act}
      onExit={onExit}
      onRestart={restart}
      onUndo={undoTo >= 0 ? undo : undefined}
      history={hist}
    />
  );
}
