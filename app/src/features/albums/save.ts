/** "Salvează în galerie": the phone's gallery in the app, a download in a browser. */
import type { Shot } from '@shared/v2';
import { isNative } from '@/lib/platform';
import { mediaUrl } from '@/state/shots';

const ALBUM = 'Nibi';

function dataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

export async function saveShot(shot: Shot): Promise<void> {
  const url = await mediaUrl(shot);
  if (!url) throw new Error('no media');
  const blob = await (await fetch(url)).blob();
  if (!isNative) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `nibi-${shot.id.slice(0, 8)}.${blob.type.includes('mp4') ? 'mp4' : blob.type.includes('webm') ? 'webm' : 'jpg'}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    return;
  }
  const { Media } = await import('@capacitor-community/media');
  const find = async () => (await Media.getAlbums()).albums.find((a) => a.name === ALBUM)?.identifier;
  let album = await find();
  if (!album) {
    await Media.createAlbum({ name: ALBUM });
    album = await find();
  }
  const options = { path: await dataUrl(blob), albumIdentifier: album, fileName: `nibi-${shot.id.slice(0, 8)}` };
  if (shot.media === 'video') await Media.saveVideo(options);
  else await Media.savePhoto(options);
}
