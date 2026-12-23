// 牆壁圍棋 II — 規則引擎（前後端共用，純函式、無相依）
export const SIZE = 7;
export const CELLS = SIZE * SIZE;

/** 0 上, 1 右, 2 下, 3 左 */
export type Dir = 0 | 1 | 2 | 3;
export const DX = [0, 1, 0, -1];
export const DY = [-1, 0, 1, 0];

export type PieceKind = 'square' | 'round';
export interface Piece {
  id: string;
  owner: number;
  kind: PieceKind;
  /** 未放置時為 -1 */
  x: number;
  y: number;
}

/** h：格 (x,y) 與 (x,y+1) 之間，索引 y*7+x；v：格 (x,y) 與 (x+1,y) 之間，索引 y*6+x */
export interface Edge {
  o: 'h' | 'v';
  i: number;
}

export type Phase = 'placement' | 'move' | 'wall' | 'over';

export type LastEvent =
  | { type: 'place'; player: number; pieceId: string }
  | { type: 'move'; player: number; pieceId: string; from: { x: number; y: number }; path: Dir[]; broke: Edge | null }
  | { type: 'wall'; player: number; edge: Edge }
  | { type: 'undo'; player: number; pieceId: string }
  | { type: 'leave'; player: number };

export interface GameResult {
  scores: number[];
  largest: number[];
  winners: number[];
}

export interface GameState {
  numPlayers: number;
  phase: Phase;
  pieces: Piece[];
  /** -1 無牆，否則為築牆者 */
  hWalls: number[];
  vWalls: number[];
  placement: { player: number; kind: PieceKind }[];
  placementIdx: number;
  current: number;
  /** 築牆階段：剛移動的棋子 */
  activePiece: string | null;
  /** 最近一次移動的起點與終點（讓對手看得出剛剛走了哪一步） */
  trail: { player: number; from: { x: number; y: number }; to: { x: number; y: number } } | null;
  /** 築牆前可以反悔：記住這次移動前的位置與被拆掉的牆 */
  undo: { pieceId: string; x: number; y: number; broke: Edge | null; brokeOwner: number } | null;
  breakUsed: boolean[];
  active: boolean[];
  turn: number;
  seq: number;
  last: LastEvent | null;
  result: GameResult | null;
}

export type Action =
  | { type: 'place'; x: number; y: number }
  | { type: 'move'; pieceId: string; path: Dir[] }
  | { type: 'wall'; dir: Dir }
  | { type: 'undo' };

export interface Move {
  pieceId: string;
  path: Dir[];
  x: number;
  y: number;
  breakEdge?: Edge;
}

// ───────────────────────── 基本工具 ─────────────────────────

export function edgeOf(x: number, y: number, d: Dir): Edge | null {
  if (d === 0) return y > 0 ? { o: 'h', i: (y - 1) * SIZE + x } : null;
  if (d === 2) return y < SIZE - 1 ? { o: 'h', i: y * SIZE + x } : null;
  if (d === 1) return x < SIZE - 1 ? { o: 'v', i: y * (SIZE - 1) + x } : null;
  return x > 0 ? { o: 'v', i: y * (SIZE - 1) + x - 1 } : null;
}

export function wallAt(s: GameState, e: Edge): number {
  return e.o === 'h' ? s.hWalls[e.i] : s.vWalls[e.i];
}
function setWall(s: GameState, e: Edge, v: number) {
  if (e.o === 'h') s.hWalls[e.i] = v;
  else s.vWalls[e.i] = v;
}
export function sameEdge(a: Edge, b: Edge) {
  return a.o === b.o && a.i === b.i;
}

export function pieceAt(s: GameState, x: number, y: number): Piece | undefined {
  for (const p of s.pieces) if (p.x === x && p.y === y) return p;
  return undefined;
}
export function getPiece(s: GameState, id: string | null): Piece | undefined {
  if (!id) return undefined;
  for (const p of s.pieces) if (p.id === id) return p;
  return undefined;
}

export function cloneState(s: GameState): GameState {
  return {
    ...s,
    pieces: s.pieces.map((p) => ({ ...p })),
    hWalls: s.hWalls.slice(),
    vWalls: s.vWalls.slice(),
    breakUsed: s.breakUsed.slice(),
    active: s.active.slice(),
  };
}

// ───────────────────────── 開局 ─────────────────────────

export function createGame(numPlayers: number): GameState {
  if (numPlayers < 2 || numPlayers > 4) throw new Error('numPlayers must be 2–4');
  const pieces: Piece[] = [];
  const placement: { player: number; kind: PieceKind }[] = [];
  if (numPlayers === 2) {
    // 圓棋固定：玩家1 F2、B6；玩家2 B2、F6（A–G 為欄、1–7 為列）
    pieces.push({ id: 'p0r0', owner: 0, kind: 'round', x: 5, y: 1 });
    pieces.push({ id: 'p0r1', owner: 0, kind: 'round', x: 1, y: 5 });
    pieces.push({ id: 'p1r0', owner: 1, kind: 'round', x: 1, y: 1 });
    pieces.push({ id: 'p1r1', owner: 1, kind: 'round', x: 5, y: 5 });
    for (const o of [0, 1]) for (const k of [0, 1]) pieces.push({ id: `p${o}s${k}`, owner: o, kind: 'square', x: -1, y: -1 });
    for (const o of [0, 1, 1, 0]) placement.push({ player: o, kind: 'square' });
  } else {
    for (let o = 0; o < numPlayers; o++) {
      pieces.push({ id: `p${o}r0`, owner: o, kind: 'round', x: -1, y: -1 });
      pieces.push({ id: `p${o}s0`, owner: o, kind: 'square', x: -1, y: -1 });
    }
    for (let o = 0; o < numPlayers; o++) placement.push({ player: o, kind: 'round' });
    for (let o = numPlayers - 1; o >= 0; o--) placement.push({ player: o, kind: 'square' });
  }
  return {
    numPlayers,
    phase: 'placement',
    pieces,
    hWalls: new Array(SIZE * (SIZE - 1)).fill(-1),
    vWalls: new Array(SIZE * (SIZE - 1)).fill(-1),
    placement,
    placementIdx: 0,
    current: placement[0].player,
    activePiece: null,
    undo: null,
    trail: null,
    breakUsed: new Array(numPlayers).fill(false),
    active: new Array(numPlayers).fill(true),
    turn: 0,
    seq: 0,
    last: null,
    result: null,
  };
}

// ───────────────────────── 領地（flood fill） ─────────────────────────

export interface Region {
  cells: number[];
  owners: number[];
}

export function computeRegions(s: GameState): { regions: Region[]; cellRegion: number[] } {
  const cellRegion = new Array<number>(CELLS).fill(-1);
  const regions: Region[] = [];
  for (let start = 0; start < CELLS; start++) {
    if (cellRegion[start] !== -1) continue;
    const id = regions.length;
    const cells: number[] = [];
    const stack = [start];
    cellRegion[start] = id;
    while (stack.length) {
      const c = stack.pop()!;
      cells.push(c);
      const x = c % SIZE;
      const y = (c - x) / SIZE;
      for (let d = 0; d < 4; d++) {
        const e = edgeOf(x, y, d as Dir);
        if (!e || wallAt(s, e) >= 0) continue;
        const n = (y + DY[d]) * SIZE + x + DX[d];
        if (cellRegion[n] === -1) {
          cellRegion[n] = id;
          stack.push(n);
        }
      }
    }
    regions.push({ cells, owners: [] });
  }
  for (const p of s.pieces) {
    if (p.x < 0) continue;
    const r = regions[cellRegion[p.y * SIZE + p.x]];
    if (!r.owners.includes(p.owner)) r.owners.push(p.owner);
  }
  return { regions, cellRegion };
}

export interface Influence {
  /** 已確定領地格數（區域內只有自己的棋子） */
  secured: number[];
  largest: number[];
  /** 爭奪中區域裡，自己最快抵達的格數（潛在地盤） */
  potential: number[];
  /** 每格的確定歸屬，-1 表示未定 */
  cellOwner: number[];
  /** 每格的潛在傾向，-1 表示無／平手 */
  cellLean: number[];
  regions: Region[];
  cellRegion: number[];
}

function distances(s: GameState, player: number): number[] {
  const dist = new Array<number>(CELLS).fill(99);
  const q: number[] = [];
  for (const p of s.pieces) {
    if (p.owner !== player || p.x < 0) continue;
    const c = p.y * SIZE + p.x;
    dist[c] = 0;
    q.push(c);
  }
  for (let h = 0; h < q.length; h++) {
    const c = q[h];
    const x = c % SIZE;
    const y = (c - x) / SIZE;
    for (let d = 0; d < 4; d++) {
      const e = edgeOf(x, y, d as Dir);
      if (!e || wallAt(s, e) >= 0) continue;
      const n = (y + DY[d]) * SIZE + x + DX[d];
      if (dist[n] > dist[c] + 1) {
        dist[n] = dist[c] + 1;
        q.push(n);
      }
    }
  }
  return dist;
}

export function computeInfluence(s: GameState): Influence {
  const { regions, cellRegion } = computeRegions(s);
  const n = s.numPlayers;
  const secured = new Array<number>(n).fill(0);
  const largest = new Array<number>(n).fill(0);
  const potential = new Array<number>(n).fill(0);
  const cellOwner = new Array<number>(CELLS).fill(-1);
  const cellLean = new Array<number>(CELLS).fill(-1);
  let dists: number[][] | null = null;
  for (const r of regions) {
    if (r.owners.length === 1) {
      const o = r.owners[0];
      secured[o] += r.cells.length;
      if (r.cells.length > largest[o]) largest[o] = r.cells.length;
      for (const c of r.cells) cellOwner[c] = o;
    } else if (r.owners.length > 1) {
      if (!dists) {
        dists = [];
        for (let p = 0; p < n; p++) dists.push(distances(s, p));
      }
      for (const c of r.cells) {
        let best = 99;
        let who = -1;
        for (const o of r.owners) {
          const d = dists[o][c];
          if (d < best) {
            best = d;
            who = o;
          } else if (d === best) who = -1;
        }
        if (who >= 0) {
          potential[who]++;
          cellLean[c] = who;
        } else if (best < 99) {
          // 距離相同：平分
          const tied = r.owners.filter((o) => dists![o][c] === best);
          for (const o of tied) potential[o] += 1 / tied.length;
        }
      }
    }
  }
  return { secured, largest, potential, cellOwner, cellLean, regions, cellRegion };
}

/** 所有區域都至多只有一位玩家的棋子 */
export function isSettled(s: GameState): boolean {
  if (s.phase === 'placement') return false;
  const { regions } = computeRegions(s);
  return regions.every((r) => r.owners.length <= 1);
}

export function computeResult(s: GameState): GameResult {
  const inf = computeInfluence(s);
  const alive: number[] = [];
  for (let p = 0; p < s.numPlayers; p++) if (s.active[p]) alive.push(p);
  let winners: number[] = [];
  for (const p of alive) {
    if (!winners.length) {
      winners = [p];
      continue;
    }
    const w = winners[0];
    const cmp = inf.secured[p] - inf.secured[w] || inf.largest[p] - inf.largest[w];
    if (cmp > 0) winners = [p];
    else if (cmp === 0) winners.push(p);
  }
  return { scores: inf.secured, largest: inf.largest, winners };
}

// ───────────────────────── 移動與築牆 ─────────────────────────

export function canBreak(s: GameState, player: number): boolean {
  return s.numPlayers >= 3 && !s.breakUsed[player];
}

/** 棋子所在格四邊中，可以築牆的方向（非外緣、尚無牆） */
export function wallOptions(s: GameState, piece: Piece): Dir[] {
  const out: Dir[] = [];
  for (let d = 0; d < 4; d++) {
    const e = edgeOf(piece.x, piece.y, d as Dir);
    if (e && wallAt(s, e) < 0) out.push(d as Dir);
  }
  return out;
}

function pathsFor(kind: PieceKind): Dir[][] {
  const out: Dir[][] = [];
  for (let d = 0; d < 4; d++) {
    out.push([d as Dir]);
    if (kind === 'square') out.push([d as Dir, d as Dir]);
    else {
      out.push([d as Dir, ((d + 1) % 4) as Dir]);
      out.push([d as Dir, ((d + 3) % 4) as Dir]);
    }
  }
  return out;
}
const SQUARE_PATHS = pathsFor('square');
const ROUND_PATHS = pathsFor('round');

export function movesForPiece(s: GameState, piece: Piece): Move[] {
  const out: Move[] = [];
  if (piece.x < 0) return out;
  const mayBreak = canBreak(s, piece.owner);
  const paths = piece.kind === 'square' ? SQUARE_PATHS : ROUND_PATHS;
  for (const path of paths) {
    let x = piece.x;
    let y = piece.y;
    let broke: Edge | undefined;
    let ok = true;
    for (const d of path) {
      const e = edgeOf(x, y, d);
      if (!e) {
        ok = false;
        break;
      }
      if (wallAt(s, e) >= 0) {
        if (!mayBreak || broke) {
          ok = false;
          break;
        }
        broke = e;
      }
      x += DX[d];
      y += DY[d];
      if (pieceAt(s, x, y)) {
        ok = false;
        break;
      }
    }
    if (ok) out.push({ pieceId: piece.id, path, x, y, breakEdge: broke });
  }
  // 完全無處可走的棋子才能原地不動（仍須有牆可築，否則這一手沒有任何效果）
  if (out.length === 0 && wallOptions(s, piece).length > 0) {
    out.push({ pieceId: piece.id, path: [], x: piece.x, y: piece.y });
  }
  return out;
}

export function legalMoves(s: GameState, player: number): Move[] {
  const out: Move[] = [];
  for (const p of s.pieces) if (p.owner === player) out.push(...movesForPiece(s, p));
  return out;
}

function samePath(a: Dir[], b: Dir[]) {
  return a.length === b.length && a.every((d, i) => d === b[i]);
}

/** 棋子全在自己的封閉領地內且無拆牆可用，或完全沒有合法行動 → 跳過 */
export function shouldSkip(s: GameState, player: number): boolean {
  const mine = s.pieces.filter((p) => p.owner === player && p.x >= 0);
  if (!mine.length) return true;
  if (!canBreak(s, player)) {
    const { regions, cellRegion } = computeRegions(s);
    if (mine.every((p) => regions[cellRegion[p.y * SIZE + p.x]].owners.length === 1)) return true;
  }
  return legalMoves(s, player).length === 0;
}

function finish(s: GameState) {
  s.phase = 'over';
  s.activePiece = null;
  s.undo = null;
  s.result = computeResult(s);
}

function activeCount(s: GameState) {
  return s.active.filter(Boolean).length;
}

function endTurn(s: GameState) {
  s.activePiece = null;
  s.undo = null;
  if (activeCount(s) <= 1 || isSettled(s)) return finish(s);
  for (let i = 1; i <= s.numPlayers; i++) {
    const cand = (s.current + i) % s.numPlayers;
    if (!s.active[cand] || shouldSkip(s, cand)) continue;
    s.current = cand;
    s.phase = 'move';
    s.turn++;
    return;
  }
  finish(s);
}

function startMoves(s: GameState) {
  s.phase = 'move';
  s.current = s.numPlayers - 1; // endTurn 從下一位（玩家 1）開始找
  endTurn(s);
}

export type ApplyResult = { ok: true; state: GameState } | { ok: false; error: string };

/** 驗證並套用一個動作；不會修改傳入的 state */
export function applyAction(prev: GameState, player: number, a: Action): ApplyResult {
  if (prev.phase === 'over') return { ok: false, error: '對局已結束' };
  if (player !== prev.current) return { ok: false, error: '還沒輪到你' };
  const s = cloneState(prev);
  s.seq++;

  if (a.type === 'place') {
    if (s.phase !== 'placement') return { ok: false, error: '現在不是放置階段' };
    const { x, y } = a;
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= SIZE || y >= SIZE)
      return { ok: false, error: '超出棋盤' };
    if (pieceAt(s, x, y)) return { ok: false, error: '這格已有棋子' };
    const slot = s.placement[s.placementIdx];
    const piece = s.pieces.find((p) => p.owner === player && p.kind === slot.kind && p.x < 0);
    if (!piece) return { ok: false, error: '沒有可放置的棋子' };
    piece.x = x;
    piece.y = y;
    s.last = { type: 'place', player, pieceId: piece.id };
    s.placementIdx++;
    if (s.placementIdx >= s.placement.length) startMoves(s);
    else s.current = s.placement[s.placementIdx].player;
    return { ok: true, state: s };
  }

  if (a.type === 'move') {
    if (s.phase !== 'move') return { ok: false, error: '現在不能移動' };
    if (!Array.isArray(a.path)) return { ok: false, error: '無效的移動' };
    const move = legalMoves(s, player).find((m) => m.pieceId === a.pieceId && samePath(m.path, a.path));
    if (!move) return { ok: false, error: '不合法的移動' };
    const piece = getPiece(s, move.pieceId)!;
    const from = { x: piece.x, y: piece.y };
    s.undo = { pieceId: piece.id, x: from.x, y: from.y, broke: move.breakEdge ?? null, brokeOwner: move.breakEdge ? wallAt(s, move.breakEdge) : -1 };
    if (move.breakEdge) {
      setWall(s, move.breakEdge, -1);
      s.breakUsed[player] = true;
    }
    piece.x = move.x;
    piece.y = move.y;
    s.trail = move.path.length ? { player, from, to: { x: move.x, y: move.y } } : null;
    s.last = { type: 'move', player, pieceId: piece.id, from, path: move.path, broke: move.breakEdge ?? null };
    if (wallOptions(s, piece).length === 0) endTurn(s);
    else {
      s.phase = 'wall';
      s.activePiece = piece.id;
    }
    return { ok: true, state: s };
  }

  if (a.type === 'wall') {
    if (s.phase !== 'wall') return { ok: false, error: '現在不能築牆' };
    const piece = getPiece(s, s.activePiece);
    if (!piece) return { ok: false, error: '找不到棋子' };
    if (!wallOptions(s, piece).includes(a.dir)) return { ok: false, error: '這裡不能築牆' };
    const e = edgeOf(piece.x, piece.y, a.dir)!;
    setWall(s, e, player);
    s.last = { type: 'wall', player, edge: e };
    endTurn(s);
    return { ok: true, state: s };
  }

  if (a.type === 'undo') {
    // 還沒築牆前可以收回這次移動，重新選棋子與位置（被拆的牆與拆牆次數一併還原）
    if (s.phase !== 'wall' || !s.undo) return { ok: false, error: '現在不能重選' };
    const piece = getPiece(s, s.undo.pieceId);
    if (!piece) return { ok: false, error: '找不到棋子' };
    piece.x = s.undo.x;
    piece.y = s.undo.y;
    if (s.undo.broke) {
      setWall(s, s.undo.broke, s.undo.brokeOwner);
      s.breakUsed[player] = false;
    }
    s.last = { type: 'undo', player, pieceId: piece.id };
    s.undo = null;
    s.trail = null;
    s.activePiece = null;
    s.phase = 'move';
    return { ok: true, state: s };
  }

  return { ok: false, error: '未知的動作' };
}

/** 玩家離開：棋子移除、牆保留，其餘玩家繼續 */
export function removePlayer(prev: GameState, player: number): GameState {
  if (prev.phase === 'over' || !prev.active[player]) return prev;
  const s = cloneState(prev);
  s.seq++;
  s.active[player] = false;
  s.pieces = s.pieces.filter((p) => p.owner !== player);
  s.last = { type: 'leave', player };
  if (activeCount(s) <= 1) {
    finish(s);
    return s;
  }
  if (s.phase === 'placement') {
    s.placement = s.placement.filter((slot, i) => i < s.placementIdx || slot.player !== player);
    if (s.placementIdx >= s.placement.length) startMoves(s);
    else s.current = s.placement[s.placementIdx].player;
    return s;
  }
  if (isSettled(s)) finish(s);
  else if (s.current === player) endTurn(s);
  return s;
}
