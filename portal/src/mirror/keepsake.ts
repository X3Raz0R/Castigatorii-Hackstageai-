/** The photo people take home from the mirror: the portal with them in it, and the sponsor's name under it. */
const W = 1080;
const H = 1350;
const PORTAL = 1020;

export interface Keepsake {
  title: string;
  accent: string;
}

/** Call in the same task as the drawing: later the canvas is already cleared. */
export function keepsake(stage: HTMLCanvasElement, opening: { x: number; y: number; r: number }, look: Keepsake, ai: boolean): Promise<Blob | null> {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#0e0b0c';
  g.fillRect(0, 0, W, H);
  const reach = opening.r * 1.26;
  const at = (W - PORTAL) / 2;
  g.imageSmoothingQuality = 'high';
  g.drawImage(stage, opening.x - reach, opening.y - reach, reach * 2, reach * 2, at, at + 14, PORTAL, PORTAL);
  g.textAlign = 'center';
  g.fillStyle = '#f7f0f2';
  let size = 66;
  g.font = `700 ${size}px 'Unbounded Variable', sans-serif`;
  size *= Math.min(1, 940 / g.measureText(look.title).width);
  g.font = `700 ${size}px 'Unbounded Variable', sans-serif`;
  g.fillText(look.title, W / 2, 1182);
  g.fillStyle = look.accent;
  g.fillRect(W / 2 - 44, 1214, 88, 6);
  g.fillStyle = '#b3a6aa';
  g.font = "500 32px 'Inter Variable', sans-serif";
  g.fillText(ai ? 'Portalul Nibi · imagine modificată cu AI' : 'Portalul Nibi', W / 2, 1276);
  return new Promise((done) => c.toBlob(done, 'image/jpeg', 0.9));
}
