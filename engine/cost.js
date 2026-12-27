import { attrCost } from './build.js';
import { caps } from './caps.js';

export const BAR_START = 25, BAR_MAX = 99;
// SG fitted to 161 bar readings on its default body: the bar leaves 25 once FREE of the budget is spent, and reads 99 once all of it is.
// A second body, 6'7" with 1270 points of caps, stood at 98 with 932 spent and one point short of full, which pins SHARE down.
// PG: five builds that maxed out in game and the game's four presets only agree between .8241 and .8244. One half-filled PG build reads 50, which puts FREE there at .2485 to .2635.
// SF, PF and C: the game's four presets of each and one build of each filled in game only agree between .73419 and .73433. One PF reading near the top is still a point lower in game.
const SHARE = { SG: 0.73462, PG: 0.8242, SF: 0.73426, PF: 0.73426, C: 0.73426 }, FREE = 0.2529;

export const spend = values => { let s = 0; for (const v of values) s += attrCost(v); return s; };
export const budgetFrom = (position, capList) => Math.ceil(SHARE[position] * capList.reduce((s, c) => s + c - 25, 0));
export const budget = body => budgetFrom(body.position, caps(body));
// What the game shows: whole numbers, stopping at 99.
export function barFill(body, values) {
  const part = spend(values) / (SHARE[body.position] * caps(body).reduce((s, c) => s + c - 25, 0));
  return Math.max(BAR_START, Math.min(BAR_MAX, Math.floor(BAR_START + (BAR_MAX - BAR_START) * (part - FREE) / (1 - FREE) + 1e-9)));
}
// The game stops accepting points at 99, so only the last click can overshoot, and a click above 89 costs 3.
export const fits = (body, values) => spend(values) - (values.some(v => v > 89) ? 3 : 1) < budget(body);
