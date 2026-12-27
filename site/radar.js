const COLOR = { 'Offense': 'var(--offense)', 'Defense': 'var(--defense)', 'Team-play': 'var(--team)' };
const R = 190, f = n => n.toFixed(1);

export function radar(axes) {
  const n = axes.length, step = 2 * Math.PI / n, at = (i, r) => [Math.cos(-Math.PI / 2 + i * step) * r, Math.sin(-Math.PI / 2 + i * step) * r], P = (i, r) => at(i, r).map(f).join(' ');
  const reach = i => axes[(i + n) % n].value / 100 * R;
  // Where the outline crosses the line between two axes, so each side's color stops halfway to the next.
  const edge = i => {
    const [x1, y1] = at(i, reach(i)), [x2, y2] = at(i + 1, reach(i + 1)), dx = Math.cos(-Math.PI / 2 + (i + .5) * step), dy = Math.sin(-Math.PI / 2 + (i + .5) * step);
    const t = (x1 * dy - y1 * dx) / ((x1 - x2) * dy - (y1 - y2) * dx);
    return `${f(x1 + (x2 - x1) * t)} ${f(y1 + (y2 - y1) * t)}`;
  };
  const sides = Object.keys(COLOR).map(side => { const own = axes.flatMap((a, i) => a.side === side ? [i] : []); return { own, a: own[0], z: own.at(-1), color: COLOR[side] }; });
  const wedge = ({ own, a, z, color }) => { const line = `${edge(a - 1)}L${own.map(i => P(i, reach(i))).join('L')}L${edge(z)}`; return `<path d="M0 0L${line}Z" fill="${color}" fill-opacity=".28"/><path d="M${line}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round"/><path d="M${P(a - .44, R + 9)}A${R + 9} ${R + 9} 0 0 1 ${P(z + .44, R + 9)}" fill="none" stroke="${color}" stroke-width="5"/>`; };
  const label = (a, i) => {
    const [x, y] = at(i, R + 26), side = Math.abs(x) < 12 ? 'middle' : x > 0 ? 'start' : 'end', [cx, cy] = at(i, reach(i));
    return `<g class="axis" data-axis="${i}"><path d="M0 0L${P(i - .5, R + 60)}L${P(i + .5, R + 60)}Z" fill="transparent"/><circle cx="${f(cx)}" cy="${f(cy)}" r="5" fill="${COLOR[a.side]}"/><text x="${f(x)}" y="${f(y + (y < -R ? -14 : y > R ? 14 : 0))}" text-anchor="${side}"><tspan class="v">${a.value}</tspan><tspan x="${f(x)}" dy="1.15em">${a.name}</tspan></text></g>`;
  };
  return `<svg class="radar" viewBox="-335 -265 670 530" role="img" aria-label="Radar chart. ${axes.map(a => `${a.name} ${a.value}`).join(', ')}">${[25, 50, 75, 100].map(v => `<circle class="ring" r="${R * v / 100}"/>`).join('')}${axes.map((_, i) => `<path class="ring" d="M0 0L${P(i, R)}"/>`).join('')}${sides.map(wedge).join('')}${axes.map(label).join('')}</svg>`;
}
