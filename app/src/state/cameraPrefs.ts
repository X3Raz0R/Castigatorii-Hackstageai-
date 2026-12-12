/** How this phone takes pictures. Kept between launches. */
import type { Shot } from '@shared/v2';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { PhotoFormat } from '@/features/camera/capture';
import { persisted } from '@/lib/storage';

interface CameraPrefs {
  format: PhotoFormat;
  /** Where the second camera of a Double was last left. */
  insetAt: NonNullable<Shot['insetAt']>;
}

export const useCameraPrefs = create<CameraPrefs>()(
  persist(
    (): CameraPrefs => ({ format: '3:4', insetAt: { x: 0, y: 0 } }),
    persisted<CameraPrefs, CameraPrefs>('nibi2:camera', (s) => s),
  ),
);
