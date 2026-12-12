/** How each kind of place looks on the map and in the search: an icon and the map-only colour of its pin. */
import { Beer, Bus, Coffee, ConciergeBell, Cross, DoorOpen, FerrisWheel, Info, Nfc, Orbit, ShoppingBag, Toilet, Umbrella, Utensils } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { PlaceCategory } from '@/data';

export const CATEGORY: Record<PlaceCategory, { name: string; icon: LucideIcon; color: string }> = {
  food: { name: 'Mâncare', icon: Utensils, color: '#ff9a5c' },
  drinks: { name: 'Băuturi', icon: Beer, color: '#f6c53c' },
  coffee: { name: 'Cafea', icon: Coffee, color: '#d3a071' },
  fun: { name: 'Distracție', icon: FerrisWheel, color: '#7db8f2' },
  shop: { name: 'Magazine', icon: ShoppingBag, color: '#b79bf5' },
  wc: { name: 'Toalete', icon: Toilet, color: '#4fd0dd' },
  medical: { name: 'Medical', icon: Cross, color: '#ff7a73' },
  topup: { name: 'Top-up', icon: Nfc, color: '#8fd98a' },
  entrance: { name: 'Intrări', icon: DoorOpen, color: '#f2a133' },
  info: { name: 'Informații', icon: Info, color: '#b3c0d2' },
  services: { name: 'Servicii', icon: ConciergeBell, color: '#b3c0d2' },
  transport: { name: 'Transport', icon: Bus, color: '#b3c0d2' },
  museum: { name: 'Muzeu', icon: Orbit, color: '#f5a3d0' },
  beach: { name: 'Plajă', icon: Umbrella, color: '#f2cf8f' },
};

export function CategoryDot({ category, size = 24 }: { category: PlaceCategory; size?: number }) {
  const { icon: Icon, color } = CATEGORY[category];
  return (
    <span className="mp-dot" style={{ width: size, height: size, background: color }}>
      <Icon size={Math.round(size * 0.6)} strokeWidth={2.3} aria-hidden="true" />
    </span>
  );
}
