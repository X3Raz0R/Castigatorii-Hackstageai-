import { useEffect } from 'react';
import { QrCode } from '@/lib/qr';
import { learnLan, useRelay } from '@/lib/relay';
import { useCrew } from '@/state/crew';
import { useGuest } from '@/state/guest';
import { useUi } from '@/state/ui';
import { Button, Sheet, useViewportHeight } from '@/ui';
import { inviteLink, reachableRelay } from './links';
import { RoundFace, useMembers } from './TargetCover';
import './crew.css';

export function InviteSheet({ groupId }: { groupId: string }) {
  const close = useUi.getState().close;
  const group = useCrew((s) => s.groups.find((g) => g.id === groupId));
  const myId = useGuest((s) => s.me.id);
  // Over USB this phone says "localhost"; the laptop knows the address others can use.
  const relay = useRelay((s) => reachableRelay(s.url) ?? s.lan[0] ?? null);
  const connected = useRelay((s) => s.status === 'online');
  const members = useMembers(groupId);
  const tall = useViewportHeight() > 700;
  useEffect(() => void learnLan(), [connected]);
  if (!group) return null;

  return (
    <Sheet
      title={group.name}
      subtitle="Prietenii scanează codul ca să intre în grup."
      footer={
        <Button size="lg" block onClick={close}>
          Gata
        </Button>
      }
    >
      <div className="cw-invite">
        <QrCode value={inviteLink(group.code, relay)} size={tall ? 240 : 200} fg="#0E0B0C" bg="#F7F0F2" label={`Cod QR pentru grupul ${group.name}`} />
        <p className="cw-code t-num selectable" aria-label={`Codul grupului: ${[...group.code].join(' ')}`}>
          {group.code}
        </p>
        {connected ? null : <p className="t-footnote t-2 cw-note">Nu ești conectat la portal. Prietenii pot intra după ce vă conectați.</p>}
      </div>
      <ul className="cw-members" aria-label="Membri" aria-live="polite">
        {members.map((m) => (
          <li key={m.id} className="cw-member">
            <RoundFace guest={m} size={55} />
            <span className="t-footnote truncate">{m.id === myId ? 'Tu' : m.name || 'Prieten'}</span>
          </li>
        ))}
        {members.length < 2 ? <li className="cw-waiting t-footnote">Aici apar prietenii, pe măsură ce intră.</li> : null}
      </ul>
    </Sheet>
  );
}
