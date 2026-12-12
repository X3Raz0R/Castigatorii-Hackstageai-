import { create } from 'qrcode';

/** Dark squares on the light tile, as one path. Square modules: this is read from two metres. */
export function showQr(el: HTMLElement, text: string): void {
  const { data, size } = create(text, { errorCorrectionLevel: 'M' }).modules;
  let d = '';
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (data[y * size + x]) d += `M${x} ${y}h1v1h-1z`;
  el.innerHTML = `<svg viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" role="img" aria-label="Cod QR pentru portal"><path d="${d}" fill="#0E0B0C"/></svg>`;
}
