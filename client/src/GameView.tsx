import { ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { isMuted, setMuted, sfx } from './sound';
import { Action, GameState, canBreak, computeInfluence, getPiece } from '../../shared/game';
import { Board } from './Board';
import { COLORS, vars } from './theme';

export interface Seat {
  name: string;
  /** 顯示在名字旁的小標記，例如「AI 困難」「你」「離線」 */
  tag?: string;
  offline?: boolean;
}

interface Props {
  state: GameState;
  seats: Seat[];
  canAct: boolean;
  onAction: (a: Action) => void;
  onExit: () => void;
  onRestart?: () => void;
  restartLabel?: string;
  /** 棋盤上方的提示（連線狀態、警告等） */
  notice?: ReactNode;
  footer?: ReactNode;
  /** 悔棋（單機） */
  onUndo?: () => void;
  /** 這一局經過的所有局面，用於結束後回放 */
  history?: GameState[];
  /** 結果視窗裡的補充說明 */
  resultNote?: string;
}

export function GameView({ state: liveState, seats, canAct: liveCanAct, onAction, onExit, onRestart, restartLabel = '再來一局', notice, footer, onUndo, history, resultNote }: Props) {
  const [mute, setMute] = useState(isMuted);
  /** 終局數地進度：已數的格數；null 表示沒有在數 */
  const [tally, setTally] = useState<number | null>(null);
  const prevLive = useRef(liveState);
  const [replay, setReplay] = useState<number | null>(null);
  const inReplay = replay !== null && !!history && !!history[replay];
  const state = inReplay ? history![replay!] : liveState;
  const canAct = inReplay ? false : liveCanAct;
  const [breakMode, setBreakMode] = useState(false);
  const [rules, setRules] = useState(false);
  const [hideResult, setHideResult] = useState(false);
  const info = useMemo(() => computeInfluence(state), [state]);
  useEffect(() => setBreakMode(false), [state.seq]);
  useEffect(() => {
    setHideResult(false);
    setReplay(null);
  }, [liveState.phase]);

  // 音效與終局數地：只對「新發生的一步」反應
  useEffect(() => {
    const prev = prevLive.current;
    prevLive.current = liveState;
    if (prev === liveState || liveState.seq <= prev.seq) {
      if (liveState.phase !== 'over') setTally(null);
      return;
    }
    const l = liveState.last;
    if (l?.type === 'place') sfx.place();
    else if (l?.type === 'move') l.broke ? sfx.breakWall() : sfx.move();
    else if (l?.type === 'undo') sfx.undo();
    else if (l?.type === 'wall') {
      sfx.wall();
      const sum = (g: GameState) => computeInfluence(g).secured.reduce((a, b) => a + b, 0);
      if (liveState.phase !== 'over' && sum(liveState) > sum(prev)) setTimeout(() => sfx.claim(), 180);
    }
    if (liveState.phase === 'over' && prev.phase !== 'over') setTally(0);
  }, [liveState]);

  // 數地順序：一位玩家數完再換下一位
  const tallyOrder = useMemo(() => {
    const out: { cell: number; owner: number }[] = [];
    if (liveState.phase !== 'over') return out;
    const owners = computeInfluence(liveState).cellOwner;
    for (let p = 0; p < liveState.numPlayers; p++) owners.forEach((o, c) => o === p && out.push({ cell: c, owner: p }));
    return out;
  }, [liveState]);
  useEffect(() => {
    if (tally === null) return;
    if (tally >= tallyOrder.length) {
      const t = setTimeout(() => {
        sfx.finish();
        setTally(null);
      }, 650);
      return () => clearTimeout(t);
    }
    const newPlayer = tally > 0 && tallyOrder[tally].owner !== tallyOrder[tally - 1].owner;
    const t = setTimeout(() => {
      sfx.tick(tally);
      setTally(tally + 1);
    }, tally === 0 ? 700 : newPlayer ? 420 : 70);
    return () => clearTimeout(t);
  }, [tally, tallyOrder]);
  const tallying = tally !== null && !inReplay;
  const counted = useMemo(() => (tallying ? new Set(tallyOrder.slice(0, tally!).map((c) => c.cell)) : null), [tallying, tally, tallyOrder]);
  const tallyScore = (i: number) => tallyOrder.slice(0, tally ?? 0).filter((c) => c.owner === i).length;

  const cur = seats[state.current];
  const over = liveState.phase === 'over' && !inReplay;
  let status = '';
  let hint = '';
  if (inReplay) {
    status = '回放';
    hint = `第 ${replay! + 1} / ${history!.length} 步`;
  } else if (tallying) status = '計算領地';
  else if (over) status = '對局結束';
  else if (state.phase === 'placement') {
    const kind = state.placement[state.placementIdx]?.kind === 'round' ? '圓棋' : '方棋';
    status = `${cur.name}放置${kind}`;
    hint = canAct ? '點一個空格放下棋子' : '';
  } else if (state.phase === 'move') {
    status = `${cur.name}的回合`;
    hint = canAct ? (breakMode ? '選棋子，再點要穿過牆抵達的位置' : '選一顆棋子，再點要去的位置') : '';
  } else {
    status = `${cur.name}築牆`;
    const p = getPiece(state, state.activePiece);
    const stayed = state.last?.type === 'move' && state.last.path.length === 0;
    hint = canAct && p ? (stayed ? '這顆棋子無處可走，留在原地築一道牆；也可以重選別顆' : '點棋子四周發亮的位置築一道牆，或重選位置') : '';
  }
  const showUndo = canAct && state.phase === 'wall' && !!state.undo;
  const showBreak = canAct && state.phase === 'move' && canBreak(state, state.current);

  const stepTo = (i: number) => setReplay(Math.max(0, Math.min(history!.length - 1, i)));
  const ranking = over && state.result
    ? seats
        .map((s, i) => ({ s, i }))
        .slice(0, state.numPlayers)
        .sort((a, b) => Number(state.active[b.i]) - Number(state.active[a.i]) || state.result!.scores[b.i] - state.result!.scores[a.i] || state.result!.largest[b.i] - state.result!.largest[a.i])
    : [];
  const winners = state.result?.winners || [];

  return (
    <div className="game">
      <header className="bar">
        <button type="button" className="ghost" onClick={onExit}>
          離開
        </button>
        <div className={`status${over ? ' over' : ''}`} style={vars({ '--pc': COLORS[state.current] })}>
          {!over && <i className="turn-dot" />}
          <strong>{status}</strong>
          {hint && <span>{hint}</span>}
        </div>
        <div className="bar-end">
          <button
            type="button"
            className={`ghost icon${mute ? ' off' : ''}`}
            aria-pressed={!mute}
            aria-label={mute ? '開啟音效' : '關閉音效'}
            onClick={() => {
              setMuted(!mute);
              setMute(!mute);
            }}
          >
            ♪
          </button>
          <button type="button" className="ghost" onClick={() => setRules(true)}>
            規則
          </button>
        </div>
      </header>

      {notice}

      <main className="table">
        <div className="board-wrap">
          <Board state={state} canAct={canAct} onAction={onAction} breakMode={breakMode} counted={counted} />
          {tallying && (
            <button type="button" className="break-btn quiet" onClick={() => setTally(null)}>
              跳過
            </button>
          )}
          {inReplay && (
            <div className="replay">
              <button type="button" className="ghost" onClick={() => stepTo(0)} aria-label="回到開頭">⏮</button>
              <button type="button" className="ghost" onClick={() => stepTo(replay! - 1)} aria-label="上一步">◀</button>
              <input type="range" min={0} max={history!.length - 1} value={replay!} onChange={(e) => stepTo(Number(e.target.value))} aria-label="回放進度" />
              <button type="button" className="ghost" onClick={() => stepTo(replay! + 1)} aria-label="下一步">▶</button>
              <button type="button" className="primary" onClick={() => setReplay(null)}>結束回放</button>
            </div>
          )}
          {!inReplay && onUndo && !over && !tallying && (
            <button type="button" className="break-btn quiet" onClick={onUndo}>
              悔棋
            </button>
          )}
          {showUndo && (
            <button type="button" className="break-btn" onClick={() => onAction({ type: 'undo' })}>
              重選位置
            </button>
          )}
          {showBreak && (
            <button type="button" className={`break-btn${breakMode ? ' on' : ''}`} onClick={() => setBreakMode((v) => !v)} aria-pressed={breakMode}>
              <i className="hammer" />
              {breakMode ? '取消拆牆' : '這一步拆牆'}
            </button>
          )}
        </div>

        <aside className="players">
          {seats.slice(0, state.numPlayers).map((s, i) => {
            const gone = !state.active[i];
            const turn = !over && state.current === i;
            return (
              <div key={i} className={`player${turn ? ' turn' : ''}${gone ? ' gone' : ''}`} style={vars({ '--pc': COLORS[i] })}>
                <div className="who">
                  <span className="chips">
                    <i className="chip round" />
                    <i className="chip square" />
                  </span>
                  <span className="name">{s.name}</span>
                  {gone ? <em>已離開</em> : s.tag && <em className={s.offline ? 'off' : ''}>{s.tag}</em>}
                </div>
                <div className="score">
                  <b>{tallying ? tallyScore(i) : info.secured[i]}</b>
                  <span>
                    格領地
                    {!over && !gone && Math.round(info.potential[i]) > 0 && <small>預估再 +{Math.round(info.potential[i])}</small>}
                  </span>
                </div>
                {state.numPlayers >= 3 && !gone && (
                  <div className={`token${state.breakUsed[i] ? ' used' : ''}`} title="拆牆">
                    <i className="hammer" />
                    {state.breakUsed[i] ? '拆牆已用' : '可拆牆一次'}
                  </div>
                )}
              </div>
            );
          })}
          {footer}
        </aside>
      </main>

      {over && state.result && !hideResult && !tallying && (
        <div className="veil" role="dialog" aria-modal="true">
          <div className="sheet result">
            <h2>{winners.length === 1 ? `${seats[winners[0]].name}獲勝` : winners.length > 1 ? '平局' : '對局結束'}</h2>
            <ol>
              {ranking.map(({ s, i }) => (
                <li key={i} className={winners.includes(i) ? 'win' : ''} style={vars({ '--pc': COLORS[i] })}>
                  <i className="chip round" />
                  <span className="name">{s.name}</span>
                  {state.active[i] ? (
                    <>
                      <b>{state.result!.scores[i]}</b>
                      <small>最大領地 {state.result!.largest[i]}</small>
                    </>
                  ) : (
                    <small>已離開</small>
                  )}
                </li>
              ))}
            </ol>
            {resultNote && <p className="muted center">{resultNote}</p>}
            <div className="row">
              <button type="button" className="ghost" onClick={() => setHideResult(true)}>
                看棋盤
              </button>
              {history && history.length > 1 && (
                <button type="button" className="ghost" onClick={() => setReplay(0)}>
                  回放
                </button>
              )}
              {onUndo && (
                <button type="button" className="ghost" onClick={onUndo}>
                  悔棋
                </button>
              )}
              {onRestart && (
                <button type="button" className="primary" onClick={onRestart}>
                  {restartLabel}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
      {over && hideResult && !tallying && (
        <button type="button" className="primary float" onClick={() => setHideResult(false)}>
          看結果
        </button>
      )}

      {rules && <Rules onClose={() => setRules(false)} />}
    </div>
  );
}

export function Rules({ onClose }: { onClose: () => void }) {
  return (
    <div className="veil" role="dialog" aria-modal="true" onClick={onClose}>
      <div className="sheet rules" onClick={(e) => e.stopPropagation()}>
        <h2>規則</h2>
        <p>用牆圍出只有自己棋子的區域，圍到的格數就是分數。格數最多的人獲勝；同分比最大的單一領地。</p>
        <dl>
          <dt>開局</dt>
          <dd>
            兩人局：每人 2 顆圓棋、2 顆方棋。圓棋固定在起始位置（先手 F2、B6，後手 B2、F6），方棋依「先手、後手、後手、先手」的順序輪流放在任意空格。
            <br />
            三人與四人局：每人 1 顆圓棋、1 顆方棋。先依順序各放一顆圓棋，再倒著順序各放一顆方棋，位置自選。
          </dd>
          <dt>移動</dt>
          <dd>方棋沿同一方向直走 1 或 2 格。圓棋走 1 格，可以再向左或向右轉彎走 1 格，不能直走 2 格。不能穿牆或穿過棋子；完全無處可走的棋子才能留在原地，點它就會直接進入築牆。</dd>
          <dt>築牆</dt>
          <dd>移動後一定要在那顆棋子所在格的四邊選一邊築牆。棋盤外緣不能築。牆對所有人都有效。牆築下去之前可以按「重選位置」收回這次移動。</dd>
          <dt>拆牆</dt>
          <dd>三人與四人局，每人一局可以拆一次：拆掉擋住這次移動的一道牆並通過。</dd>
          <dt>結束</dt>
          <dd>每個區域都只剩一位玩家的棋子時立刻結束。兩顆棋子在同一個區域只算一次。</dd>
        </dl>
        <button type="button" className="primary" onClick={onClose}>
          知道了
        </button>
      </div>
    </div>
  );
}
