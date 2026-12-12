/** What the three map sheets share. */
import { formatDistance } from '@/lib/geo';
import { useMap } from '@/state/map';
import type { MapTarget } from '@/state/map';
import { useUi } from '@/state/ui';

/** "Du-mă acolo": clears the screen, shows the map and starts the walk. */
export function goThere(target: MapTarget): void {
  const ui = useUi.getState();
  ui.closeAll();
  ui.setFace('map');
  useMap.getState().routeTo(target);
}

/** "6 min pe jos, 410 m", plus an honest note when a position is made up. */
export function walkLine(walk: { minutes: number; metres: number; simulated: boolean }): string {
  return `${walk.minutes} min pe jos, ${formatDistance(walk.metres, 'ro')}${walk.simulated ? ' (simulat)' : ''}`;
}
