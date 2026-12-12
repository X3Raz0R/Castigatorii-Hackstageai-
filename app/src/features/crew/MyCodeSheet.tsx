import { useEffect, useMemo } from 'react';
import { ScanLine } from 'lucide-react';
import { QrCode } from '@/lib/qr';
import { learnLan, useRelay } from '@/lib/relay';
import { useCrew } from '@/state/crew';
import { useGuest } from '@/state/guest';
import { isSampleId } from '@/state/samples';
import { useUi } from '@/state/ui';
import { Button, Sheet, useViewportHeight } from '@/ui';
import { friendLink, reachableRelay } from './links';
import { NameSheet } from './NameSheet';
import { RoundFace } from './TargetCover';
import './crew.css';

/** My own QR: whoever scans it is my friend, both ways. Below it, the friends I have. */
export function MyCodeSheet() {
  const { close, replace, toast } = useUi.getState();
  const me = useGuest((s) => s.me);
  const people = useCrew((s) => s.people);
  // Over USB this phone says "localhost"; the laptop knows the address others can use.
  const relay = useRelay((s) => reachableRelay(s.url) ?? s.lan[0] ?? null);
  const connected = useRelay((s) => s.status === 'online');
  const tall = useViewportHeight() > 700;
  useEffect(() => void learnLan(), [connected]);
  const friends = useMemo(
    () =>
      Object.values(people)
        .filter((p) => !isSampleId(p.id))
        .sort((a, b) => a.name.localeCompare(b.name, 'ro')),
    [people],
  );

  // A code for a nameless person would add "somebody": ask first, then show it.
  if (!me.name) return <NameSheet onDone={() => {}} onClose={close} />;

  const link = friendLink(me.id, relay);
  const copy = () => {
    navigator.clipboard.writeText(link).then(
      () => toast('Link copiat', 'ok'),
      () => toast('Linkul nu a putut fi copiat.', 'warn'),
    );
  };

  return (
    <Sheet
      title="Codul meu"
      subtitle="Un prieten îl scanează și sunteți prieteni amândoi."
      footer={
        <div className="cw-actions">
          <Button size="lg" block icon={<ScanLine />} onClick={() => replace({ kind: 'scan' })}>
            Scanează un prieten
          </Button>
          <Button variant="secondary" size="lg" block onClick={copy}>
            Copiază linkul
          </Button>
        </div>
      }
    >
      <div className="cw-invite">
        <QrCode value={link} size={tall ? 240 : 200} fg="#0E0B0C" bg="#F7F0F2" label={`Codul QR al lui ${me.name}`} />
        <p className="cw-myname t-title truncate">{me.name}</p>
        {connected ? null : <p className="t-footnote t-2 cw-note">Nu ești conectat la portal. Prietenii te pot adăuga după ce vă conectați.</p>}
      </div>
      <section className="cw-friends" aria-label="Prietenii tăi">
        <h3 className="t-headline">Prietenii tăi</h3>
        {friends.length ? (
          <ul className="cw-members" aria-live="polite">
            {friends.map((p) => (
              <li key={p.id} className="cw-member">
                <RoundFace guest={p} size={55} />
                <span className="t-footnote truncate">{p.name || 'Prieten'}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="cw-empty t-footnote t-2">Încă nimeni. Arată-le codul de mai sus.</p>
        )}
      </section>
    </Sheet>
  );
}
