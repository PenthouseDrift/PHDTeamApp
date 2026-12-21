/**
 * How often a good player should win each round, in percent (index 0 = round 1). The rivals are built and tested to
 * hit these (see calibrate.ts). They are kept out of config.ts on purpose: config.ts is also loaded by the browser, and
 * players are never shown these numbers. Only the server and the simulation script import this file.
 *
 * Lowered from 90/85/80/70/60/40 (tuned for a mix of casual and good play), when real players were winning about 9
 * rounds in 10 and half of all cups. A good player now wins the whole cup about 1 time in 28.
 */
export const ROUND_TARGET_WIN_PCT = [85, 75, 65, 55, 45, 35];
export const targetWinPctFor = (round: number): number => ROUND_TARGET_WIN_PCT[Math.min(ROUND_TARGET_WIN_PCT.length, Math.max(1, round)) - 1];
