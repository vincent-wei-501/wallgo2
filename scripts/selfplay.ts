// 規則引擎自我檢查：AI 自我對局跑到終局，並驗證幾條關鍵規則
import assert from 'node:assert';
import { chooseActions, Difficulty } from '../shared/ai';
import { applyAction, computeInfluence, createGame, GameState, legalMoves, movesForPiece, removePlayer } from '../shared/game';

function play(n: number, diffs: Difficulty[], leaveAt = -1): GameState {
  let s = createGame(n);
  let steps = 0;
  while (s.phase !== 'over') {
    if (++steps > 3000) throw new Error('game did not terminate');
    if (steps === leaveAt) {
      s = removePlayer(s, n - 1);
      continue;
    }
    const acts = chooseActions(s, s.current, diffs[s.current]);
    assert(acts.length, 'AI returned no action');
    for (const a of acts) {
      const r = applyAction(s, s.current, a);
      assert(r.ok, !r.ok ? r.error : '');
      s = r.state;
    }
  }
  return s;
}

// 2 人開局固定圓棋位置：F2、B6／B2、F6
const g = createGame(2);
const at = (id: string) => {
  const p = g.pieces.find((q) => q.id === id)!;
  return 'ABCDEFG'[p.x] + (p.y + 1);
};
assert.deepEqual([at('p0r0'), at('p0r1'), at('p1r0'), at('p1r1')], ['F2', 'B6', 'B2', 'F6']);
assert.deepEqual(g.placement.map((p) => p.player), [0, 1, 1, 0]);
assert.deepEqual(createGame(3).placement.map((p) => p.player + p.kind[0]), ['0r', '1r', '2r', '2s', '1s', '0s']);
assert.deepEqual(createGame(4).placement.map((p) => p.player), [0, 1, 2, 3, 3, 2, 1, 0]);

// 圓棋不能直走 2 格；方棋不能轉彎
const round = g.pieces.find((p) => p.id === 'p0r0')!;
for (const m of movesForPiece(g, round)) if (m.path.length === 2) assert.notEqual(m.path[0], m.path[1]);
let t = createGame(2);
for (const [x, y] of [[3, 3], [0, 0], [6, 6], [3, 0]]) {
  const r = applyAction(t, t.current, { type: 'place', x, y });
  assert(r.ok);
  t = r.state;
}
for (const m of legalMoves(t, 0).filter((m) => m.pieceId.includes('s') && m.path.length === 2)) assert.equal(m.path[0], m.path[1]);
// 不是自己的回合、不合法路徑都會被拒絕
assert(!applyAction(t, 1, { type: 'move', pieceId: 'p1s0', path: [1] }).ok);
assert(!applyAction(t, 0, { type: 'move', pieceId: 'p0s0', path: [1, 2] }).ok);
assert(!applyAction(t, 0, { type: 'wall', dir: 0 }).ok);

const t0 = Date.now();
const tally: Record<string, number> = {};
for (let i = 0; i < 12; i++) {
  for (const n of [2, 3, 4]) {
    const diffs: Difficulty[] = n === 2 ? ['hard', 'easy'] : ['hard', 'normal', 'easy', 'normal'];
    const s = play(n, diffs, i % 4 === 3 && n > 2 ? 25 + i : -1);
    const inf = computeInfluence(s);
    assert(inf.regions.every((r) => r.owners.length <= 1), 'ended while contested');
    assert(s.result!.winners.length >= 1);
    const key = `${n}P winner seat ${s.result!.winners.join('=')}`;
    tally[key] = (tally[key] || 0) + 1;
  }
}
console.log(tally);
console.log(`36 games OK in ${Date.now() - t0} ms`);
