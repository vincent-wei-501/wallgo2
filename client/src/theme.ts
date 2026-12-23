import type { CSSProperties } from 'react';

/** 紅、深藍、青綠、赭黃 */
export const COLORS = ['#c9523f', '#3d6ec6', '#2c9f8b', '#d6a03a'];
export const SEAT_NAMES = ['紅方', '藍方', '綠方', '黃方'];

export const vars = (o: Record<string, string | number>) => o as CSSProperties;
