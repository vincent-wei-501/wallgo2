// 連線同步的純邏輯（不依賴 Firebase，方便測試）
// 沒有伺服器裁判：出手的人用規則引擎產生下一個狀態，其他人用同一份引擎重算驗證。
import { Action, GameState, applyAction, createGame, removePlayer } from './game';

/** 存在資料庫 rooms/{code}/game 的節點。狀態以 JSON 字串保存，避免 RTDB 吃掉空陣列與 null */
export interface GameNode {
  rev: number;
  json: string;
  kind: 'start' | 'action' | 'leave';
  /** 目前輪到誰（供資料庫規則檢查），對局結束時為空字串 */
  turnUid: string;
  /** 這次變更的內容：{seat, action} 或 {seat}，JSON 字串 */
  act: string;
}

export function pack(rev: number, s: GameState, kind: GameNode['kind'], act: unknown, uidBySeat: string[]): GameNode {
  return {
    rev,
    json: JSON.stringify(s),
    kind,
    turnUid: s.phase === 'over' ? '' : uidBySeat[s.current] ?? '',
    act: act === null ? '' : JSON.stringify(act),
  };
}

export function startNode(prevRev: number, players: number, uidBySeat: string[]): GameNode {
  return pack(prevRev + 1, createGame(players), 'start', null, uidBySeat);
}

export function actionNode(cur: GameNode, seat: number, action: Action, uidBySeat: string[]): GameNode | { error: string } {
  const r = applyAction(JSON.parse(cur.json) as GameState, seat, action);
  if (!r.ok) return { error: r.error };
  return pack(cur.rev + 1, r.state, 'action', { seat, action }, uidBySeat);
}

/** 回傳 null 代表不需要變更（已離開或對局已結束） */
export function leaveNode(cur: GameNode, seat: number, uidBySeat: string[]): GameNode | null {
  const s = JSON.parse(cur.json) as GameState;
  if (s.phase === 'over' || !s.active[seat]) return null;
  return pack(cur.rev + 1, removePlayer(s, seat), 'leave', { seat }, uidBySeat);
}

/** 用規則引擎重算，確認 next 是 prev 的合法下一步。無法比對（跳號、新開局）時視為通過 */
export function verifyStep(prev: GameNode, next: GameNode): boolean {
  if (next.kind === 'start' || next.rev !== prev.rev + 1) return true;
  try {
    const before = JSON.parse(prev.json) as GameState;
    const act = JSON.parse(next.act) as { seat: number; action?: Action };
    if (next.kind === 'leave') return JSON.stringify(removePlayer(before, act.seat)) === next.json;
    const r = applyAction(before, act.seat, act.action!);
    return r.ok && JSON.stringify(r.state) === next.json;
  } catch {
    return false;
  }
}
