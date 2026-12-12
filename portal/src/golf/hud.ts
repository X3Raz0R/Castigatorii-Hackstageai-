/** Words and numbers over the course: readable from five metres, gone with the course. */
import type { Best } from './best.ts';
import { HOLES, PAR } from './holes.ts';
import './golf.css';

const el = (tag: string, cls: string, parent: HTMLElement): HTMLElement => {
  const e = document.createElement(tag);
  e.className = cls;
  parent.append(e);
  return e;
};

/** Writes only what changed: most frames change nothing. */
function say(e: HTMLElement, text: string): void {
  if (e.textContent !== text) e.textContent = text;
}

const ARC = 100;

export class Hud {
  private readonly root = el('div', 'gh', document.body);
  private readonly ring = el('div', 'gh-ring', this.root);
  private readonly title = el('p', 'gh-title', this.ring);
  private readonly dots = el('p', 'gh-dots', this.ring);
  private readonly line = el('p', 'gh-line', this.ring);
  private readonly shout = el('div', 'gh-shout', this.ring);
  private readonly panel = el('section', 'gh-panel', this.root);
  private readonly gauge: SVGCircleElement;
  private readonly percent: HTMLElement;
  private panelKey = '';

  constructor() {
    const box = el('div', 'gh-gauge', this.ring);
    // The left side of the ring, filled from the bottom up.
    box.innerHTML = `<svg viewBox="0 0 200 200" aria-hidden="true"><circle class="t" cx="100" cy="100" r="93" pathLength="360" stroke-dasharray="${ARC} 260"/><circle class="v" cx="100" cy="100" r="93" pathLength="360" stroke-dasharray="0 360"/></svg>`;
    this.gauge = box.querySelector('.v')!;
    this.percent = el('b', '', box);
  }

  show(on: boolean): void {
    this.root.classList.toggle('is-on', on);
  }

  caption(title: string, line: string, used = 0, shots = 0): void {
    say(this.title, title);
    say(this.line, line);
    const key = `${used}/${shots}`;
    if (this.dots.dataset.key === key) return;
    this.dots.dataset.key = key;
    this.dots.replaceChildren(...Array.from({ length: shots }, (_, i) => Object.assign(document.createElement('i'), { className: i < used ? 'is-used' : '' })));
  }

  /** null hides it. */
  power(p: number | null): void {
    this.ring.classList.toggle('has-power', p !== null);
    if (p === null) return;
    this.gauge.setAttribute('stroke-dasharray', `${Math.max(0.1, p * ARC)} 360`);
    say(this.percent, `${Math.round(p * 100)}%`);
  }

  /** One big word in the middle; it stays until the next call. */
  big(title: string, line = '', kind: 'win' | 'plain' = 'plain'): void {
    this.shout.className = `gh-shout ${kind}`;
    this.shout.replaceChildren();
    if (!title) return;
    el('strong', '', this.shout).textContent = title;
    if (line) el('span', '', this.shout).textContent = line;
    void this.shout.offsetWidth; // starts the entrance again
    this.shout.classList.add('is-in');
  }

  /** Beside the ring: tonight's five best, or the card of the game being played. */
  table(title: string, rows: { name: string; note?: string; value: string; on?: boolean }[], foot = ''): void {
    const key = JSON.stringify([title, rows, foot]);
    if (key === this.panelKey) return;
    this.panelKey = key;
    this.panel.replaceChildren();
    if (rows.length === 0) return;
    el('h2', '', this.panel).textContent = title;
    const list = el('ol', '', this.panel);
    for (const r of rows) {
      const li = el('li', r.on ? 'is-on' : '', list);
      const name = el('span', '', li);
      name.textContent = r.name;
      if (r.note) el('small', '', name).textContent = r.note;
      el('b', '', li).textContent = r.value;
    }
    if (foot) el('p', '', this.panel).textContent = foot;
  }

  best(list: Best[], mine?: Best): void {
    this.table(
      'Top azi',
      list.map((b, i) => ({ name: `${i + 1}. ${b.name}`, value: String(b.total), on: mine !== undefined && b.id === mine.id && b.at === mine.at })),
      `Lovituri la ${HOLES.length} găuri. Par ${PAR}.`,
    );
  }

  card(name: string, scores: number[], at: number, next: string | undefined): void {
    this.table(
      name || 'Joc',
      HOLES.map((h, i) => ({ name: h.name, note: `par ${h.par}`, value: scores[i] === undefined ? '·' : String(scores[i]), on: i === at })),
      next ? `Urmează ${next}` : '',
    );
  }
}
