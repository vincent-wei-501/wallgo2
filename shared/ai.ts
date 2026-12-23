// 牆壁圍棋 II — AI：以 flood fill 領地評估（確定領地＋潛在地盤）決策
import {
  Action,
  GameState,
  SIZE,
  applyAction,
  canBreak,
  computeInfluence,
  getPiece,
  legalMoves,
  pieceAt,
  wallOptions,
} from './game';

export type Difficulty = 'easy' | 'normal' | 'hard';

/** 從 me 的角度評估局面：自己的（確定＋潛在）地盤 − 最強對手的 */
export function evaluate(s: GameState, me: number): number {
  if (s.phase === 'over' && s.result) {
    // 終局用實際分差評估，量級和對局中一致。
    // （以前輸了就給極低分，落後的電腦會為了不讓對局結束而一直拖延。）
    const r = s.result;
    let other = 0;
    for (let p = 0; p < s.numPlayers; p++) if (p !== me && s.active[p]) other = Math.max(other, r.scores[p]);
    const win = r.winners.includes(me) ? (r.winners.length > 1 ? 1.5 : 3) : 0;
    return r.scores[me] - other + win + 0.4;
  }
  const inf = computeInfluence(s);
  const est = (p: number) => inf.secured[p] + 0.9 * inf.potential[p];
  let best = -99;
  let sum = 0;
  let cnt = 0;
  for (let p = 0; p < s.numPlayers; p++) {
    if (p === me || !s.active[p]) continue;
    const e = est(p);
    best = Math.max(best, e);
    sum += e;
    cnt++;
  }
  let v = est(me) - best;
  if (cnt > 1) v += 0.25 * (est(me) - sum / cnt);
  if (canBreak(s, me)) v += 0.8; // 拆牆留在手上有價值
  return v;
}

interface Option {
  actions: Action[];
  state: GameState;
}

/** 列舉這位玩家一整個回合（移動＋築牆）的所有結果 */
function turnOptions(s: GameState, p: number): Option[] {
  const out: Option[] = [];
  if (s.phase === 'placement') {
    for (let y = 0; y < SIZE; y++)
      for (let x = 0; x < SIZE; x++) {
        if (pieceAt(s, x, y)) continue;
        const a: Action = { type: 'place', x, y };
        const r = applyAction(s, p, a);
        if (r.ok) out.push({ actions: [a], state: r.state });
      }
    return out;
  }
  const walls = (s1: GameState, pre: Action[]) => {
    const piece = getPiece(s1, s1.activePiece);
    if (!piece) return;
    for (const d of wallOptions(s1, piece)) {
      const w: Action = { type: 'wall', dir: d };
      const r = applyAction(s1, p, w);
      if (r.ok) out.push({ actions: [...pre, w], state: r.state });
    }
  };
  if (s.phase === 'wall') {
    walls(s, []);
    return out;
  }
  if (s.phase === 'move') {
    for (const m of legalMoves(s, p)) {
      const a: Action = { type: 'move', pieceId: m.pieceId, path: m.path };
      const r = applyAction(s, p, a);
      if (!r.ok) continue;
      if (r.state.phase === 'wall' && r.state.current === p) walls(r.state, [a]);
      else out.push({ actions: [a], state: r.state });
    }
  }
  return out;
}

function greedyState(s: GameState, p: number): GameState | null {
  let best: GameState | null = null;
  let bv = -Infinity;
  for (const o of turnOptions(s, p)) {
    const v = evaluate(o.state, p);
    if (v > bv) {
      bv = v;
      best = o.state;
    }
  }
  return best;
}

function bestFollow(st: GameState, me: number): number {
  if (st.phase === 'over' || st.current !== me) return evaluate(st, me);
  let best = -Infinity;
  for (const o of turnOptions(st, me)) best = Math.max(best, evaluate(o.state, me));
  return best === -Infinity ? evaluate(st, me) : best;
}

/**
 * 困難：假設下一位對手會從他最好的幾手裡，挑對我最不利的那一手（其餘對手走各自的最佳一手），
 * 再看我下一手能到的最好局面。
 */
function lookahead(start: GameState, me: number, width = 6): number {
  if (start.phase === 'over' || start.current === me) return bestFollow(start, me);
  const opp = start.current;
  const replies = turnOptions(start, opp)
    .map((o) => ({ st: o.state, v: evaluate(o.state, opp) }))
    .sort((a, b) => b.v - a.v)
    .slice(0, width);
  if (!replies.length) return evaluate(start, me);
  let worst = Infinity;
  for (const r of replies) {
    let st = r.st;
    for (let guard = 0; guard < st.numPlayers && st.phase !== 'over' && st.current !== me; guard++) {
      const nx = greedyState(st, st.current);
      if (!nx) break;
      st = nx;
    }
    worst = Math.min(worst, bestFollow(st, me));
  }
  return worst;
}

export function chooseActions(s: GameState, p: number, diff: Difficulty, rng: () => number = Math.random): Action[] {
  const opts = turnOptions(s, p);
  if (!opts.length) return [];
  const placing = s.phase === 'placement';
  const noise = diff === 'easy' ? 5 : diff === 'normal' ? 0.8 : 0.15;
  const scored = opts.map((o) => {
    let v = evaluate(o.state, p);
    if (placing) {
      // 開局略偏好靠中央、避免貼邊
      const a = o.actions[0] as { x: number; y: number };
      v -= 0.12 * (Math.abs(a.x - 3) + Math.abs(a.y - 3));
    }
    return { o, v };
  });
  if (diff !== 'easy' && !placing) {
    // 普通：只看對手最好的一手回應；困難：看對手最好的六手裡對我最不利的
    const hard = diff === 'hard';
    scored.sort((a, b) => b.v - a.v);
    const beam = scored.slice(0, hard ? 12 : 6);
    let best = beam[0];
    let bv = -Infinity;
    for (const c of beam) {
      const v = lookahead(c.o.state, p, hard ? 6 : 1) + 0.2 * c.v + (rng() * 2 - 1) * noise;
      if (v > bv) {
        bv = v;
        best = c;
      }
    }
    return best.o.actions;
  }
  let best = scored[0];
  let bv = -Infinity;
  for (const c of scored) {
    const v = c.v + (rng() * 2 - 1) * noise;
    if (v > bv) {
      bv = v;
      best = c;
    }
  }
  return best.o.actions;
}
