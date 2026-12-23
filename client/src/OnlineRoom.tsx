import { useState } from 'react';
import { GameView, Seat } from './GameView';
import { useRoom } from './online';
import { COLORS, vars } from './theme';

const NAME_KEY = 'wallgo2.name';

export default function OnlineRoom({ onExit }: { onExit: () => void }) {
  const net = useRoom();
  const [name, setName] = useState(() => {
    try {
      return localStorage.getItem(NAME_KEY) || '';
    } catch {
      return '';
    }
  });
  const [codeInput, setCodeInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };
  const myName = () => {
    const n = name.trim().slice(0, 12) || '玩家';
    try {
      localStorage.setItem(NAME_KEY, n);
    } catch {
      /* ignore */
    }
    return n;
  };

  const { room, uid } = net;

  // 還沒進房間
  if (!room) {
    const waiting = !net.ready || (net.code && !room);
    return (
      <div className="page">
        <header className="bar">
          <button type="button" className="ghost" onClick={onExit}>
            返回
          </button>
          <div className="status">
            <strong>連線對戰</strong>
          </div>
          <span />
        </header>
        <div className="panel narrow">
          {waiting && !net.error ? (
            <p className="muted">{net.code ? `正在回到房間 ${net.code}` : '連線中'}</p>
          ) : (
            <>
              <label className="field">
                你的名字
                <input value={name} maxLength={12} placeholder="玩家" onChange={(e) => setName(e.target.value)} />
              </label>
              <button type="button" className="primary wide" disabled={busy || !net.ready} onClick={() => run(() => net.create(myName()))}>
                建立房間
              </button>
              <div className="or">或輸入朋友給你的房間碼</div>
              <div className="join">
                <input
                  className="code-input"
                  value={codeInput}
                  maxLength={5}
                  placeholder="ABCDE"
                  autoCapitalize="characters"
                  onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                />
                <button type="button" className="primary" disabled={busy || !net.ready || codeInput.length !== 5} onClick={() => run(() => net.join(codeInput, myName()))}>
                  加入
                </button>
              </div>
            </>
          )}
          {net.error && <p className="error">{net.error}</p>}
        </div>
      </div>
    );
  }

  const me = room.members.find((m) => m.uid === uid)!;
  const isHost = room.hostUid === uid;
  const alive = room.members.filter((m) => !m.left);
  const leave = () => run(net.leave).then(onExit);

  // 對局中
  if (room.status === 'playing' && room.game) {
    const g = room.game;
    const seats: Seat[] = [];
    for (const m of room.members) {
      seats[m.seat] = seats[m.seat] ?? {
        name: m.name,
        tag: m.uid === uid ? '你' : m.left ? undefined : m.online ? undefined : '離線',
        offline: !m.online && m.uid !== uid,
      };
    }
    for (let i = 0; i < g.numPlayers; i++) seats[i] = seats[i] ?? { name: `玩家 ${i + 1}` };
    const canAct = g.phase !== 'over' && g.current === me.seat && g.active[me.seat];
    const waitingFor = room.members.find((m) => m.seat === g.current && !m.left);
    return (
      <GameView
        state={g}
        seats={seats}
        canAct={canAct}
        onAction={net.act}
        onExit={leave}
        onRestart={isHost && alive.length >= 2 ? net.start : undefined}
        restartLabel={`再來一局（${alive.length} 人）`}
        notice={
          <>
            {!net.connected && <div className="notice warn">與伺服器的連線中斷，正在重新連線</div>}
            {net.warning && <div className="notice warn">{net.warning}</div>}
            {net.error && <div className="notice warn">{net.error}</div>}
            {net.connected && g.phase !== 'over' && waitingFor && !waitingFor.online && waitingFor.uid !== uid && (
              <div className="notice">{waitingFor.name}離線了，兩分鐘內沒回來會自動退出對局</div>
            )}
          </>
        }
        footer={<div className="room-tag">房間 {room.code}</div>}
      />
    );
  }

  // 等候室
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(room.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* 無法複製時玩家可以直接看畫面上的碼 */
    }
  };
  return (
    <div className="page">
      <header className="bar">
        <button type="button" className="ghost" onClick={leave}>
          離開房間
        </button>
        <div className="status">
          <strong>等候室</strong>
          <span>{net.connected ? '已連線' : '重新連線中'}</span>
        </div>
        <span />
      </header>
      <div className="panel narrow">
        <button type="button" className="code" onClick={copy} title="複製房間碼">
          {room.code.split('').map((c, i) => (
            <b key={i}>{c}</b>
          ))}
          <small>{copied ? '已複製' : '點一下複製，傳給朋友'}</small>
        </button>

        <ul className="members">
          {alive.map((m, i) => (
            <li key={m.uid} style={vars({ '--pc': COLORS[i] })}>
              <i className="chip round" />
              <span className="name">{m.name}</span>
              {m.uid === room.hostUid && <em>房主</em>}
              {m.uid === uid && <em>你</em>}
              {!m.online && m.uid !== uid && <em className="off">離線</em>}
            </li>
          ))}
          {Array.from({ length: Math.max(0, room.capacity - alive.length) }, (_, i) => (
            <li key={'e' + i} className="empty">
              等待加入
            </li>
          ))}
        </ul>

        {isHost ? (
          <>
            <div className="field">
              人數
              <div className="seg">
                {[2, 3, 4].map((n) => (
                  <button key={n} type="button" className={room.capacity === n ? 'on' : ''} disabled={n < alive.length} onClick={() => net.setCapacity(n)}>
                    {n} 人
                  </button>
                ))}
              </div>
            </div>
            <button type="button" className="primary wide" disabled={busy || alive.length < 2} onClick={() => run(net.start)}>
              {alive.length < 2 ? '至少要 2 人才能開始' : `開始對局（${alive.length} 人）`}
            </button>
          </>
        ) : (
          <p className="muted">等房主開始對局</p>
        )}
        {net.error && <p className="error">{net.error}</p>}
      </div>
    </div>
  );
}
