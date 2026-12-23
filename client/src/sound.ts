// 音效（Web Audio 即時合成，不需要音檔）與震動
const KEY = 'wallgo2.muted';
let muted = false;
try {
  muted = localStorage.getItem(KEY) === '1';
} catch {
  /* ignore */
}
let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  if (muted) return null;
  try {
    if (!ctx) ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}
// 手機瀏覽器要在使用者第一次觸碰後才能出聲
if (typeof window !== 'undefined') window.addEventListener('pointerdown', () => audio(), { passive: true });

function tone(freq: number, dur: number, opts: { type?: OscillatorType; gain?: number; at?: number; slide?: number } = {}) {
  const c = audio();
  if (!c) return;
  const t = c.currentTime + (opts.at ?? 0);
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = opts.type ?? 'sine';
  o.frequency.setValueAtTime(freq, t);
  if (opts.slide) o.frequency.exponentialRampToValueAtTime(opts.slide, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(opts.gain ?? 0.2, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(c.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function knock(freq: number, dur: number, gain: number, at = 0) {
  const c = audio();
  if (!c) return;
  const t = c.currentTime + at;
  const n = Math.floor(c.sampleRate * dur);
  const buf = c.createBuffer(1, n, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  f.Q.value = 1.2;
  const g = c.createGain();
  g.gain.value = gain;
  src.connect(f).connect(g).connect(c.destination);
  src.start(t);
}

const buzz = (ms: number | number[]) => {
  if (muted) return;
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* 不支援震動的裝置 */
  }
};

export const sfx = {
  /** 棋子落在木盤上 */
  move() {
    tone(520, 0.09, { slide: 300, gain: 0.22 });
    knock(1800, 0.05, 0.35);
    buzz(8);
  },
  place() {
    tone(440, 0.11, { slide: 250, gain: 0.25 });
    knock(1500, 0.06, 0.4);
    buzz(10);
  },
  /** 木條卡進槽裡 */
  wall() {
    tone(190, 0.16, { slide: 110, gain: 0.3, type: 'triangle' });
    knock(700, 0.09, 0.5);
    buzz(14);
  },
  breakWall() {
    knock(400, 0.25, 0.7);
    knock(2400, 0.12, 0.3, 0.04);
    tone(140, 0.25, { slide: 60, gain: 0.25, type: 'sawtooth' });
    buzz([20, 30, 20]);
  },
  undo() {
    tone(380, 0.08, { slide: 520, gain: 0.12 });
  },
  /** 圍成領地 */
  claim() {
    [523, 659, 784].forEach((f, i) => tone(f, 0.28, { type: 'triangle', gain: 0.16, at: i * 0.07 }));
    buzz([12, 40, 24]);
  },
  /** 終局數地：音高隨格數上升 */
  tick(i: number) {
    tone(420 * Math.pow(1.035, Math.min(i, 30)), 0.06, { type: 'triangle', gain: 0.12 });
  },
  finish() {
    [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.5, { type: 'triangle', gain: 0.16, at: i * 0.11 }));
    tone(262, 0.9, { gain: 0.14, at: 0.33 });
    buzz([20, 60, 40]);
  },
};

export const isMuted = () => muted;
export function setMuted(v: boolean) {
  muted = v;
  try {
    localStorage.setItem(KEY, v ? '1' : '0');
  } catch {
    /* ignore */
  }
  if (!v) tone(660, 0.1, { gain: 0.12, type: 'triangle' });
}
