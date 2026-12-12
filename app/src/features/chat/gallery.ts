/**
 * Saving a photo to the phone, so a snap is never lost while it waits in the outbox.
 *
 * Native: the "Nibi" album of the system gallery (@capacitor-community/media);
 * if that is refused, Documents/Nibi through the filesystem plugin.
 * Web: a normal download.
 */
import { isNative } from '@/lib/platform';
import { blobToDataUrl } from './image';

export const ALBUM = 'Nibi';

/** Where the photo ended up. */
export type SavedHow = 'gallery' | 'files' | 'download';
export type GalleryResult = SavedHow | 'failed';

let albumId: string | null = null;

async function nibiAlbum(): Promise<string> {
  if (albumId) return albumId;
  const { Media } = await import('@capacitor-community/media');
  // Android allows several albums with one name; ours is the one under the public albums path.
  const root = await Media.getAlbumsPath()
    .then((r) => r.path)
    .catch(() => '');
  const find = async (): Promise<string | undefined> => {
    const { albums } = await Media.getAlbums();
    const named = albums.filter((a) => a.name === ALBUM);
    return (named.find((a) => root !== '' && a.identifier.startsWith(root)) ?? named[0])?.identifier;
  };
  let id = await find();
  if (!id) {
    await Media.createAlbum({ name: ALBUM });
    id = await find();
  }
  if (!id) throw new Error('album unavailable');
  albumId = id;
  return id;
}

async function saveToAlbum(dataUrl: string, fileName: string): Promise<void> {
  const { Media } = await import('@capacitor-community/media');
  try {
    await Media.savePhoto({ path: dataUrl, albumIdentifier: await nibiAlbum(), fileName });
  } catch (err) {
    // The album may have been deleted from the gallery app since we cached it.
    if (!albumId) throw err;
    albumId = null;
    await Media.savePhoto({ path: dataUrl, albumIdentifier: await nibiAlbum(), fileName });
  }
}

async function saveToDocuments(dataUrl: string, fileName: string): Promise<void> {
  const { Directory, Filesystem } = await import('@capacitor/filesystem');
  await Filesystem.writeFile({
    path: `${ALBUM}/${fileName}.jpg`,
    // Without an encoding the plugin expects bare base64 and writes binary.
    data: dataUrl.slice(dataUrl.indexOf(',') + 1),
    directory: Directory.Documents,
    recursive: true,
  });
}

function download(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${fileName}.jpg`;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  // The download reads the URL asynchronously.
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** "nibi-20260711-210455" — sorts by time in any file manager. */
export function photoFileName(at: Date = new Date()): string {
  const p = (n: number): string => String(n).padStart(2, '0');
  return `nibi-${at.getFullYear()}${p(at.getMonth() + 1)}${p(at.getDate())}-${p(at.getHours())}${p(at.getMinutes())}${p(at.getSeconds())}`;
}

/** Never throws; `'failed'` means the photo exists only inside the app. */
export async function saveToGallery(blob: Blob, fileName: string = photoFileName()): Promise<GalleryResult> {
  if (!isNative) {
    try {
      download(blob, fileName);
      return 'download';
    } catch {
      return 'failed';
    }
  }
  let dataUrl: string;
  try {
    dataUrl = await blobToDataUrl(blob);
  } catch {
    return 'failed';
  }
  try {
    await saveToAlbum(dataUrl, fileName);
    return 'gallery';
  } catch (err) {
    console.warn('[nibi] gallery save failed, trying Documents', err);
  }
  try {
    await saveToDocuments(dataUrl, fileName);
    return 'files';
  } catch (err) {
    console.warn('[nibi] could not save the photo anywhere', err);
    return 'failed';
  }
}
