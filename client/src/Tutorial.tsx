import { useState } from 'react';
import { Action, GameState, Piece, applyAction, computeInfluence, createGame } from '../../shared/game';
import { Board } from './Board';

/** 教學用的小場景：只放需要的棋子，輪到玩家 0 移動 */
function scene(mine: Piece[], h: number[] = [], v: number[] = []): GameState {
  const s = createGame(2);
  s.pieces = [...mine, { id: 'p1r0', owner: 1, kind: 'round', x: 5, y: 5 }];
  s.placementIdx = s.placement.length;
  s.phase = 'move';
  s.current = 0;
  s.turn = 1;
  for (const i of h) s.hWalls[i] = 0;
  for (const i of v) s.vWalls[i] = 0;
  return s;
}

interface Step {
  make: () => GameState;
  move: string;
  wall: string;
  done: string;
  /** 回傳 false 代表這一步沒達成，要重來 */
  check?: (s: GameState) => boolean;
  retry?: string;
}

const STEPS: Step[] = [
  {
    make: () => scene([{ id: 'p0s0', owner: 0, kind: 'square', x: 3, y: 3 }]),
    move: '這是方棋。點它，再點一個發亮的位置。方棋只能沿同一個方向直走 1 或 2 格。',
    wall: '移動後一定要築一道牆。點棋子四周發亮的位置；想換位置可以按「重選位置」。',
    done: '很好。每個回合都是這樣：移動一顆棋子，再築一道牆。',
  },
  {
    make: () => scene([{ id: 'p0r0', owner: 0, kind: 'round', x: 3, y: 3 }]),
    move: '這是圓棋。它走 1 格後可以向左或向右轉彎再走 1 格，所以能走到斜對角，但不能直走 2 格。',
    wall: '一樣要築牆。牆對所有人都有效，也包括你自己。',
    done: '沒錯。方棋走直線，圓棋會轉彎。',
  },
  {
    // 左上角 2×2 只差 B2 下方一個缺口
    make: () => scene([{ id: 'p0s0', owner: 0, kind: 'square', x: 1, y: 0 }], [7], [1, 7]),
    move: '牆會把棋盤分成區域。區域裡只有你的棋子，那一塊就是你的領地。把方棋往下走一格到 B2。',
    wall: '現在把 B2 下方的缺口封起來。',
    done: '圍成了，4 格領地。所有區域都只剩一位玩家的棋子時對局結束，領地最多的人獲勝。',
    check: (s) => computeInfluence(s).secured[0] > 0,
    retry: '還沒封住。把方棋走到 B2，再在它的下方築牆，再試一次。',
  },
];

export function Tutorial({ onExit, onPlay }: { onExit: () => void; onPlay: () => void }) {
  const [idx, setIdx] = useState(0);
  const [state, setState] = useState<GameState>(() => STEPS[0].make());
  const [failed, setFailed] = useState(false);
  const step = STEPS[idx];
  const turnEnded = state.phase === 'over' || state.current !== 0;
  const success = turnEnded && (!step.check || step.check(state));
  const last = idx === STEPS.length - 1;

  const act = (a: Action) => {
    const r = applyAction(state, 0, a);
    if (!r.ok) return;
    const ended = r.state.phase === 'over' || r.state.current !== 0;
    if (ended && step.check && !step.check(r.state)) {
      setFailed(true);
      setState(step.make());
    } else {
      setFailed(false);
      setState(r.state);
    }
  };
  const next = () => {
    setFailed(false);
    setIdx(idx + 1);
    setState(STEPS[idx + 1].make());
  };

  const text = success ? step.done : failed ? step.retry! : state.phase === 'wall' ? step.wall : step.move;
  return (
    <div className="game">
      <header className="bar">
        <button type="button" className="ghost" onClick={onExit}>
          離開
        </button>
        <div className="status">
          <strong>新手教學</strong>
          <span>
            {idx + 1} / {STEPS.length}
          </span>
        </div>
        <span />
      </header>
      <main className="table tutor">
        <div className={`coach${success ? ' ok' : ''}${failed ? ' bad' : ''}`}>
          <p>{text}</p>
          {success &&
            (last ? (
              <div className="row">
                <button type="button" className="ghost" onClick={onExit}>
                  回主選單
                </button>
                <button type="button" className="primary" onClick={onPlay}>
                  開始對局
                </button>
              </div>
            ) : (
              <button type="button" className="primary" onClick={next}>
                下一步
              </button>
            ))}
        </div>
        <div className="board-wrap">
          <Board state={state} canAct={!turnEnded} onAction={act} />
          {!turnEnded && state.phase === 'wall' && state.undo && (
            <button type="button" className="break-btn" onClick={() => act({ type: 'undo' })}>
              重選位置
            </button>
          )}
        </div>
      </main>
    </div>
  );
}
