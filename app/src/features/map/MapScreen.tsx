/** The 3D night map of Nibiru. Agent B builds markers, zones and route on top of this. */
import { useRef } from 'react';
import 'maplibre-gl/dist/maplibre-gl.css';
import { NIBIRU_ID } from '@/data';
import { useMapEngine } from './useMapEngine';
import './map.css';

export function MapScreen() {
  const container = useRef<HTMLDivElement>(null);
  useMapEngine(container, NIBIRU_ID, 0, 0);
  return (
    <div className="mp-root">
      <div ref={container} className="mp-canvas" />
    </div>
  );
}
