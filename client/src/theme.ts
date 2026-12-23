import type { CSSProperties } from 'react';

/** 可選的玩家顏色 */
export const PALETTE = [
  { name: '紅', hex: '#c9523f' },
  { name: '藍', hex: '#3d6ec6' },
  { name: '綠', hex: '#2c9f8b' },
  { name: '黃', hex: '#d6a03a' },
  { name: '紫', hex: '#8a5cc7' },
  { name: '粉', hex: '#d96a9c' },
  { name: '白', hex: '#d9d2c3' },
  { name: '墨', hex: '#4b4a55' },
];

const DEFAULT = PALETTE.slice(0, 4).map((c) => c.hex);
/** 目前這一局各座位的顏色 */
export const COLORS: string[] = [...DEFAULT];
export function setColors(list?: string[]) {
  (list ?? DEFAULT).forEach((c, i) => (COLORS[i] = c ?? DEFAULT[i]));
}
export const SEAT_NAMES = ['紅方', '藍方', '綠方', '黃方'];

export const vars = (o: Record<string, string | number>) => o as CSSProperties;
