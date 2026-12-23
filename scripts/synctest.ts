// 同步層檢查：合法步驟通過驗證，竄改過的狀態會被抓到
import assert from 'node:assert';
import { chooseActions } from '../shared/ai';
import { GameState } from '../shared/game';
import { actionNode, leaveNode, startNode, verifyStep } from '../shared/sync';

const uids = ['u0', 'u1', 'u2'];
let node = startNode(0, 3, uids);
assert.equal(node.turnUid, 'u0');
let steps = 0;
for (;;) {
  const s = JSON.parse(node.json) as GameState;
  if (s.phase === 'over') break;
  if (steps === 30) {
    const nx = leaveNode(node, 2, uids)!;
    assert(verifyStep(node, nx));
    node = nx;
    steps++;
    continue;
  }
  const a = chooseActions(s, s.current, 'normal')[0];
  assert('error' in actionNode(node, (s.current + 1) % 3, a, uids), 'wrong seat must be rejected');
  const nx = actionNode(node, s.current, a, uids);
  assert(!('error' in nx));
  assert(verifyStep(node, nx), 'legal step must verify');
  const forged = { ...nx, json: nx.json.replace('"turn":', '"turn":1') };
  if (forged.json !== nx.json) assert(!verifyStep(node, forged), 'tampered state must fail');
  const ns = JSON.parse(nx.json) as GameState;
  assert.equal(nx.turnUid, ns.phase === 'over' ? '' : uids[ns.current]);
  node = nx;
  steps++;
}
assert.equal(leaveNode(node, 0, uids), null);
console.log(`sync OK, ${steps} steps, rev ${node.rev}`);
