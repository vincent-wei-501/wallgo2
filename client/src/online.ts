// 連線模式：Firebase Realtime Database＋匿名登入（無伺服器）
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { initializeApp } from 'firebase/app';
import { getAuth, onAuthStateChanged, signInAnonymously } from 'firebase/auth';
import {
  get,
  getDatabase,
  onDisconnect,
  onValue,
  ref,
  remove,
  runTransaction,
  serverTimestamp,
  set,
  update,
} from 'firebase/database';
import { firebaseConfig } from './firebaseConfig';
import type { Action, GameState } from '../../shared/game';
import { GameNode, actionNode, leaveNode, startNode, verifyStep } from '../../shared/sync';

/** 斷線後保留座位的時間，逾時視為離開 */
const GRACE_MS = 120_000;
const SESSION_KEY = 'wallgo2.room';
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getDatabase(app);
const roomRef = (code: string, sub = '') => ref(db, `wallgo/rooms/${code}${sub ? '/' + sub : ''}`);

export interface Member {
  uid: string;
  name: string;
  seat: number;
  /** PALETTE 的索引 */
  color: number;
  left: boolean;
  online: boolean;
  joinedAt: number;
  seenAt: number;
}
export interface Room {
  code: string;
  hostUid: string;
  capacity: number;
  status: 'lobby' | 'playing';
  members: Member[];
  game: GameState | null;
}

const loadSession = () => {
  try {
    return localStorage.getItem(SESSION_KEY);
  } catch {
    return null;
  }
};
const saveSession = (code: string | null) => {
  try {
    if (code) localStorage.setItem(SESSION_KEY, code);
    else localStorage.removeItem(SESSION_KEY);
  } catch {
    /* 無法使用 localStorage 時只是不能自動重連 */
  }
};

function explain(e: unknown): string {
  const msg = String((e as { code?: string; message?: string })?.code || (e as Error)?.message || e);
  if (msg.includes('PERMISSION_DENIED') || msg.includes('permission_denied')) return '資料庫拒絕了這次寫入（權限不足或不是你的回合）';
  if (msg.includes('operation-not-allowed')) return 'Firebase 尚未啟用匿名登入';
  if (msg.includes('network')) return '網路連線有問題，請稍後再試';
  return msg;
}

export function useRoom() {
  const [uid, setUid] = useState<string | null>(null);
  const [code, setCode] = useState<string | null>(loadSession);
  const [raw, setRaw] = useState<any>(null);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');
  const offset = useRef(0);
  const verified = useRef<GameNode | null>(null);

  // 匿名登入：同一個瀏覽器會拿到同一個 uid，重新整理後可回到原座位
  useEffect(() => {
    const off = onAuthStateChanged(auth, (u) => setUid(u ? u.uid : null));
    signInAnonymously(auth).catch((e) => setError(explain(e)));
    const off2 = onValue(ref(db, '.info/serverTimeOffset'), (s) => (offset.current = s.val() || 0));
    const off3 = onValue(ref(db, '.info/connected'), (s) => setConnected(!!s.val()));
    return () => {
      off();
      off2();
      off3();
    };
  }, []);

  // 訂閱房間
  useEffect(() => {
    if (!uid || !code) {
      setRaw(null);
      return;
    }
    return onValue(
      roomRef(code),
      (snap) => {
        const v = snap.val();
        const me = v?.members?.[uid];
        if (!v || !me || me.left) {
          saveSession(null);
          setCode(null);
          setRaw(null);
          verified.current = null;
        } else setRaw(v);
      },
      (e) => setError(explain(e)),
    );
  }, [uid, code]);

  // 在線狀態：斷線時由 Firebase 伺服器端自動標記
  useEffect(() => {
    if (!uid || !code || !connected) return;
    const p = roomRef(code, `presence/${uid}`);
    onDisconnect(p)
      .set({ online: false, at: serverTimestamp() })
      .then(() => set(p, { online: true, at: serverTimestamp() }))
      .catch(() => {});
  }, [uid, code, connected]);

  const room = useMemo<Room | null>(() => {
    if (!raw || !code) return null;
    const members: Member[] = Object.entries<any>(raw.members || {})
      .map(([id, m]) => ({
        uid: id,
        name: m.name || '玩家',
        seat: m.seat ?? 0,
        color: typeof m.color === 'number' ? m.color : m.seat ?? 0,
        left: !!m.left,
        online: !!raw.presence?.[id]?.online,
        joinedAt: m.joinedAt || 0,
        seenAt: raw.presence?.[id]?.at || m.joinedAt || 0,
      }))
      .sort((a, b) => a.joinedAt - b.joinedAt || a.uid.localeCompare(b.uid));
    let game: GameState | null = null;
    try {
      game = raw.game?.json ? JSON.parse(raw.game.json) : null;
    } catch {
      game = null;
    }
    return {
      code,
      hostUid: raw.meta?.hostUid || '',
      capacity: raw.meta?.capacity || 2,
      status: raw.meta?.status === 'playing' ? 'playing' : 'lobby',
      members,
      game,
    };
  }, [raw, code]);

  const roomLive = useRef<Room | null>(null);
  roomLive.current = room;
  const uidBySeat = () => {
    const out: string[] = [];
    for (const m of roomLive.current?.members || []) out[m.seat] = out[m.seat] ?? m.uid;
    return out;
  };

  // 驗證別人送來的每一步
  useEffect(() => {
    const node = raw?.game as GameNode | undefined;
    if (!node) {
      verified.current = null;
      return;
    }
    const prev = verified.current;
    if (prev && node.rev !== prev.rev && !verifyStep(prev, node)) {
      setWarning('偵測到一步不符合規則的變更，棋盤可能已被竄改。建議房主重新開局。');
    } else if (node.kind === 'start') setWarning('');
    verified.current = node;
  }, [raw?.game?.rev, raw?.game?.json]);

  const create = useCallback(
    async (name: string) => {
      if (!uid) return;
      setError('');
      try {
        for (let tries = 0; tries < 5; tries++) {
          let c = '';
          for (let i = 0; i < 5; i++) c += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
          if ((await get(roomRef(c, 'meta'))).exists()) continue;
          await set(roomRef(c), {
            meta: { hostUid: uid, capacity: 2, status: 'lobby', createdAt: serverTimestamp() },
            members: { [uid]: { name, seat: 0, color: 0, left: false, joinedAt: serverTimestamp() } },
          });
          saveSession(c);
          setCode(c);
          return;
        }
        setError('無法產生房間碼，請再試一次');
      } catch (e) {
        setError(explain(e));
      }
    },
    [uid],
  );

  const join = useCallback(
    async (input: string, name: string) => {
      if (!uid) return;
      setError('');
      const c = input.trim().toUpperCase();
      if (!/^[A-Z0-9]{5}$/.test(c)) return setError('房間碼是 5 個英數字');
      try {
        let reason = '';
        const res = await runTransaction(
          roomRef(c),
          (cur) => {
            reason = '';
            if (cur === null) return cur; // 本機快取還沒有資料時，讓伺服器回傳真實內容後重試
            const members = cur.members || {};
            if (members[uid] && !members[uid].left) return cur;
            const count = Object.values<any>(members).filter((m) => !m.left).length;
            if (cur.meta?.status !== 'lobby') reason = '這個房間已經開始對局';
            else if (count >= (cur.meta?.capacity || 2)) reason = '房間已滿';
            if (reason) return;
            const taken = Object.values<any>(members).filter((m) => !m.left).map((m) => m.color);
            let color = 0;
            while (taken.includes(color) && color < 7) color++;
            cur.members = { ...members, [uid]: { name, seat: count, color, left: false, joinedAt: Date.now() + offset.current } };
            return cur;
          },
          { applyLocally: false },
        );
        if (reason) return setError(reason);
        if (!res.snapshot.exists()) return setError('找不到這個房間，請確認房間碼');
        saveSession(c);
        setCode(c);
      } catch (e) {
        setError(explain(e));
      }
    },
    [uid],
  );

  /** 把某位玩家移出（自己離開，或斷線逾時）：棋子移除、牆保留 */
  const evict = useCallback(async (target: Member) => {
    const r = roomLive.current;
    if (!r) return;
    const seats = uidBySeat();
    if (r.status === 'playing') {
      await runTransaction(
        roomRef(r.code, 'game'),
        (cur: GameNode | null) => {
          if (cur === null) return cur;
          return leaveNode(cur, target.seat, seats) ?? undefined;
        },
        { applyLocally: false },
      );
    }
    const others = r.members.filter((m) => !m.left && m.uid !== target.uid);
    if (!others.length) {
      await remove(roomRef(r.code));
      return;
    }
    const updates: Record<string, unknown> = {};
    if (r.status === 'playing') updates[`members/${target.uid}/left`] = true;
    else {
      updates[`members/${target.uid}`] = null;
      updates[`presence/${target.uid}`] = null;
    }
    if (r.hostUid === target.uid) updates['meta/hostUid'] = (others.find((m) => m.online) || others[0]).uid;
    await update(roomRef(r.code), updates);
  }, []);

  const leave = useCallback(async () => {
    const r = roomLive.current;
    const me = r?.members.find((m) => m.uid === uid);
    saveSession(null);
    try {
      if (r && me) {
        await onDisconnect(roomRef(r.code, `presence/${me.uid}`)).cancel();
        await evict(me);
      }
    } catch (e) {
      setError(explain(e));
    }
    setCode(null);
  }, [uid, evict]);

  // 斷線逾時處理：由「還在線上、最早加入」的那位玩家負責執行，避免大家重複寫入
  useEffect(() => {
    if (!uid || !code) return;
    const t = setInterval(() => {
      const r = roomLive.current;
      if (!r || !connected) return;
      const alive = r.members.filter((m) => !m.left);
      const arbiter = alive.find((m) => m.online || m.uid === uid);
      if (!arbiter || arbiter.uid !== uid) return;
      const now = Date.now() + offset.current;
      for (const m of alive) {
        if (m.uid !== uid && !m.online && now - m.seenAt > GRACE_MS) evict(m).catch(() => {});
      }
    }, 5000);
    return () => clearInterval(t);
  }, [uid, code, connected, evict]);

  const setCapacity = useCallback(async (n: number) => {
    const r = roomLive.current;
    if (!r) return;
    try {
      await set(roomRef(r.code, 'meta/capacity'), n);
    } catch (e) {
      setError(explain(e));
    }
  }, []);

  /** 換顏色：別人用掉的不能選 */
  const setColor = useCallback(
    async (n: number) => {
      const r = roomLive.current;
      if (!r || !uid || r.members.some((m) => !m.left && m.uid !== uid && m.color === n)) return;
      try {
        await set(roomRef(r.code, `members/${uid}/color`), n);
      } catch (e) {
        setError(explain(e));
      }
    },
    [uid],
  );

  const start = useCallback(async () => {
    const r = roomLive.current;
    if (!r) return;
    const alive = r.members.filter((m) => !m.left);
    if (alive.length < 2) return setError('至少需要 2 位玩家');
    const updates: Record<string, unknown> = {};
    alive.forEach((m, i) => (updates[`members/${m.uid}/seat`] = i));
    for (const m of r.members.filter((x) => x.left)) {
      updates[`members/${m.uid}`] = null;
      updates[`presence/${m.uid}`] = null;
    }
    updates['game'] = startNode(raw?.game?.rev ?? 0, alive.length, alive.map((m) => m.uid));
    updates['meta/status'] = 'playing';
    updates['meta/capacity'] = Math.max(r.capacity, alive.length);
    try {
      setError('');
      await update(roomRef(r.code), updates);
    } catch (e) {
      setError(explain(e));
    }
  }, [raw?.game?.rev]);

  /** 對局結束後回到等候室：可以換顏色、換人數、讓新朋友加入，再開下一局 */
  const backToLobby = useCallback(async () => {
    const r = roomLive.current;
    if (!r) return;
    const updates: Record<string, unknown> = { 'meta/status': 'lobby' };
    r.members.filter((m) => !m.left).forEach((m, i) => (updates[`members/${m.uid}/seat`] = i));
    for (const m of r.members.filter((x) => x.left)) {
      updates[`members/${m.uid}`] = null;
      updates[`presence/${m.uid}`] = null;
    }
    try {
      setError('');
      await update(roomRef(r.code), updates);
    } catch (e) {
      setError(explain(e));
    }
  }, []);

  const act = useCallback(
    async (action: Action) => {
      const r = roomLive.current;
      const me = r?.members.find((m) => m.uid === uid);
      if (!r || !me) return;
      const seats = uidBySeat();
      let reason = '';
      try {
        await runTransaction(
          roomRef(r.code, 'game'),
          (cur: GameNode | null) => {
            reason = '';
            if (cur === null) return cur;
            const next = actionNode(cur, me.seat, action, seats);
            if ('error' in next) {
              reason = next.error;
              return;
            }
            return next;
          },
          { applyLocally: false },
        );
        if (reason) setError(reason);
        else setError('');
      } catch (e) {
        setError(explain(e));
      }
    },
    [uid],
  );

  return { uid, ready: !!uid, connected, code, room, error, warning, setError, create, join, leave, setCapacity, setColor, start, backToLobby, act };
}
