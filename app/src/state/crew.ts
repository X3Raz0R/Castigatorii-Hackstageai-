/** People, groups, live positions and the current "Pentru" choice. */
import type { Group, Guest, GuestLocation, Target } from '@shared/v2';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { onRelay, sendRelay } from '@/lib/relay';
import { uuid } from '@/lib/ids';
import { persisted } from '@/lib/storage';
import { useGuest } from './guest';
import { useUi } from './ui';

interface CrewState {
  groups: Group[];
  /** Everyone I share a group with (never me). */
  people: Record<string, Guest>;
  online: string[];
  locations: Record<string, GuestLocation>;
  /** Who the next shot is for. */
  target: Target;
  setTarget(target: Target): void;
  createGroup(name: string): Group;
  joinGroup(code: string): boolean;
}

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function joinCode(): string {
  let out = '';
  for (let i = 0; i < 6; i++) out += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  return out;
}

const mergeGroup = (groups: Group[], g: Group): Group[] =>
  groups.some((x) => x.id === g.id) ? groups.map((x) => (x.id === g.id ? g : x)) : [...groups, g];

export const useCrew = create<CrewState>()(
  persist(
    (set, get) => ({
      groups: [],
      people: {},
      online: [],
      locations: {},
      target: { kind: 'me' },
      setTarget: (target) => set({ target }),
      createGroup: (name) => {
        const group: Group = {
          id: uuid(),
          name: name.trim().slice(0, 32),
          code: joinCode(),
          memberIds: [useGuest.getState().me.id],
          createdAt: Date.now(),
        };
        set({ groups: [...get().groups, group], target: { kind: 'group', id: group.id } });
        sendRelay({ t: 'group.create', group });
        return group;
      },
      joinGroup: (code) => sendRelay({ t: 'group.join', code: code.trim().toUpperCase() }),
    }),
    persisted<CrewState, Pick<CrewState, 'groups' | 'people' | 'target'>>('nibi2:crew', (s) => ({
      groups: s.groups,
      people: s.people,
      target: s.target,
    })),
  ),
);

/** Display name of a target. */
export function targetName(target: Target, s: Pick<CrewState, 'groups' | 'people'> = useCrew.getState()): string {
  if (target.kind === 'me') return 'Doar eu';
  if (target.kind === 'group') return s.groups.find((g) => g.id === target.id)?.name ?? 'Grup';
  return s.people[target.id]?.name || 'Prieten';
}

onRelay((msg) => {
  const s = useCrew.getState();
  const myId = useGuest.getState().me.id;
  switch (msg.t) {
    case 'welcome': {
      const people = { ...s.people };
      for (const g of msg.guests) if (g.id !== myId) people[g.id] = g;
      const locations = { ...s.locations };
      for (const l of msg.locations) if (l.guestId !== myId) locations[l.guestId] = l;
      // Groups made while offline: tell the relay now.
      for (const g of s.groups) {
        if (!g.sample && !msg.groups.some((x) => x.id === g.id)) sendRelay({ t: 'group.create', group: g });
      }
      useCrew.setState({
        people,
        locations,
        online: msg.online.filter((id) => id !== myId),
        groups: msg.groups.reduce(mergeGroup, s.groups),
      });
      break;
    }
    case 'guest':
      if (msg.guest.id === myId) break;
      useCrew.setState({
        people: { ...s.people, [msg.guest.id]: msg.guest },
        online: msg.online
          ? [...new Set([...s.online, msg.guest.id])]
          : s.online.filter((id) => id !== msg.guest.id),
      });
      break;
    case 'group': {
      const joined = !s.groups.some((g) => g.id === msg.group.id) && msg.group.memberIds.includes(myId);
      useCrew.setState({ groups: mergeGroup(s.groups, msg.group) });
      if (joined) {
        // Scanned in-app or from the system camera: the next photo is for them.
        s.setTarget({ kind: 'group', id: msg.group.id });
        useUi.getState().toast(`Ai intrat în ${msg.group.name}`, 'ok');
      }
      break;
    }
    case 'loc':
      if (msg.loc.guestId !== myId) useCrew.setState({ locations: { ...s.locations, [msg.loc.guestId]: msg.loc } });
      break;
  }
});
