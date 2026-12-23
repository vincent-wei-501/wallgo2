import { Suspense, lazy, useMemo, useState } from 'react';
import { applyAction, createGame, GameState } from '../../shared/game';
import { chooseActions, Difficulty } from '../../shared/ai';
import { Board } from './Board';
import { Rules } from './GameView';
import { LocalGame, LocalSeat } from './LocalGame';
import { isConfigured } from './firebaseConfig';
import { SEAT_NAMES, setColors } from './theme';
import { Tutorial } from './Tutorial';

const OnlineRoom = lazy(() => import('./OnlineRoom'));

type Screen = { at: 'home' } | { at: 'local'; seats: LocalSeat[]; key: number } | { at: 'online' } | { at: 'tutorial' };

/** 邀請連結 ?room=XXXXX */
const invite = new URLSearchParams(location.search).get('room') || '';

/** 首頁展示用：固定亂數種子跑出的一個中盤局面 */
function demoState(): GameState {
  let seed = 20261223;
  const rng = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  let s = createGame(2);
  for (let i = 0; i < 26 && s.phase !== 'over'; i++) {
    for (const a of chooseActions(s, s.current, 'normal', rng)) {
      const r = applyAction(s, s.current, a);
      if (!r.ok) return s;
      if (r.state.phase === 'over') return s;
      s = r.state;
    }
  }
  return s;
}

export default function App() {
  const [screen, setScreen] = useState<Screen>(invite ? { at: 'online' } : { at: 'home' });
  const [mode, setMode] = useState<'ai' | 'hotseat'>('ai');
  const [humans, setHumans] = useState(2);
  const [bots, setBots] = useState(1);
  const [diff, setDiff] = useState<Difficulty>('normal');
  const [rules, setRules] = useState(false);
  const demo = useMemo(demoState, []);
  const home = () => {
    setColors();
    if (location.search) history.replaceState(null, '', location.pathname);
    setScreen({ at: 'home' });
  };

  function startLocal() {
    setColors();
    const seats: LocalSeat[] =
      mode === 'hotseat'
        ? Array.from({ length: humans }, (_, i) => ({ name: SEAT_NAMES[i], ai: null }))
        : [{ name: SEAT_NAMES[0], ai: null }, ...Array.from({ length: bots }, (_, i) => ({ name: SEAT_NAMES[i + 1], ai: diff }))];
    setScreen({ at: 'local', seats, key: Date.now() });
  }

  if (screen.at === 'tutorial') return <Tutorial onExit={home} onPlay={() => startLocal()} />;
  if (screen.at === 'local') return <LocalGame key={screen.key} seats={screen.seats} onExit={home} />;
  if (screen.at === 'online') {
    if (!isConfigured)
      return (
        <div className="page">
          <header className="bar">
            <button type="button" className="ghost" onClick={home}>
              返回
            </button>
            <div className="status">
              <strong>連線對戰</strong>
            </div>
            <span />
          </header>
          <div className="panel narrow">
            <p>連線對戰還沒設定好。</p>
            <p className="muted">把 Firebase 網頁應用程式的設定貼進 client/src/firebaseConfig.ts 再重新建置，步驟寫在 README。</p>
          </div>
        </div>
      );
    return (
      <Suspense fallback={<div className="page"><div className="panel narrow"><p className="muted">載入中</p></div></div>}>
        <OnlineRoom onExit={home} inviteCode={invite} />
      </Suspense>
    );
  }


  return (
    <div className="home">
      <div className="hero">
        <div className="title">
          <h1>牆壁圍棋<span>2</span></h1>
        </div>
        <Board state={demo} canAct={false} className="demo" />
      </div>

      <div className="menu">
        <section className="panel">
          <h2>單機</h2>
          <div className="seg">
            <button type="button" className={mode === 'ai' ? 'on' : ''} onClick={() => setMode('ai')}>
              對戰電腦
            </button>
            <button type="button" className={mode === 'hotseat' ? 'on' : ''} onClick={() => setMode('hotseat')}>
              同機輪流
            </button>
          </div>
          {mode === 'ai' ? (
            <>
              <div className="field">
                電腦對手
                <div className="seg">
                  {[1, 2, 3].map((n) => (
                    <button key={n} type="button" className={bots === n ? 'on' : ''} onClick={() => setBots(n)}>
                      {n} 位
                    </button>
                  ))}
                </div>
              </div>
              <div className="field">
                難度
                <div className="seg">
                  {(['easy', 'normal', 'hard'] as Difficulty[]).map((d) => (
                    <button key={d} type="button" className={diff === d ? 'on' : ''} onClick={() => setDiff(d)}>
                      {{ easy: '簡單', normal: '普通', hard: '困難' }[d]}
                    </button>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <div className="field">
              玩家人數
              <div className="seg">
                {[2, 3, 4].map((n) => (
                  <button key={n} type="button" className={humans === n ? 'on' : ''} onClick={() => setHumans(n)}>
                    {n} 人
                  </button>
                ))}
              </div>
            </div>
          )}
          <button type="button" className="primary wide" onClick={startLocal}>
            開始對局
          </button>
        </section>

        <section className="panel">
          <h2>連線</h2>
          <p className="muted">建立房間，把房間碼傳給朋友，各自用手機加入。二到四人。</p>
          <button type="button" className="primary wide" onClick={() => setScreen({ at: 'online' })}>
            建立或加入房間
          </button>
          <div className="row two">
            <button type="button" className="ghost" onClick={() => setScreen({ at: 'tutorial' })}>
              新手教學
            </button>
            <button type="button" className="ghost" onClick={() => setRules(true)}>
              看規則
            </button>
          </div>
        </section>
      </div>
      {rules && <Rules onClose={() => setRules(false)} />}
    </div>
  );
}
