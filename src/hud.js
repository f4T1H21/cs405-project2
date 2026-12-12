// HUD and screens (G6, G7, G8): plain DOM over the canvas, as in the Week 9 race game.
// The HUD is visible in every state; the text is only rewritten when a value changes.
const $ = id => document.getElementById(id);
const last = {};
function set(id, text) { if (last[id] !== text) { last[id] = text; $(id).textContent = text; } }

export function updateHud(lives, score, distance, speed, modeText) {
  set('lives', '♥'.repeat(lives) + '♡'.repeat(3 - lives));
  set('score', String(score));
  set('dist', String(Math.max(0, Math.round(distance))));
  set('speed', String(Math.round(speed)));
  set('mode', modeText);
}

const SCREENS = { start: 'start', paused: 'paused', god: 'godhint', over: 'over', win: 'win' };
export function showScreen(state, score) {
  for (const [s, id] of Object.entries(SCREENS)) $(id).style.display = s === state ? 'block' : 'none';
  if (state === 'over') $('overScore').textContent = score;
  if (state === 'win') $('winScore').textContent = score;
}
