import { useEffect, useId, useRef } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { UserRoundPlus, UsersRound, X } from 'lucide-react';
import { gateById } from '@/data';
import { drawPicture, paintPortal, portalPictures } from '@/features/map/scene/world/portalArt';
import { followLink, openLink, parseLink, portalName } from '@/lib/deepLinks';
import { useUi } from '@/state/ui';
import { Button, haptic, reducedTween, spring } from '@/ui';
import { pushDismiss } from '@/ui/dismiss';
import './spotted.css';

const ART_PX = 144;
const AWAY = 280;

/** Slides in over the camera when a Nibi code is in the picture. Nobody has to open the scanner first. */
export function SpottedCard({ code, onDismiss }: { code: string; onDismiss(): void }) {
  const link = parseLink(code);
  const reduced = useReducedMotion();
  const title = useId();
  useEffect(() => pushDismiss(onDismiss), [onDismiss]);
  if (!link) return null;
  const gate = link.kind === 'portal' ? gateById(link.gateId) : undefined;

  const go = (): void => {
    haptic('light');
    onDismiss();
    if (link.kind !== 'portal') {
      // A group or a friend answers on its own, with a toast.
      openLink(code);
      return;
    }
    const ui = useUi.getState();
    void followLink(link).then((problem) => problem && ui.toast(problem, 'warn'));
    ui.open({ kind: gate?.game ? 'golf' : 'portalLive', gateId: link.gateId });
  };

  return (
    <motion.section
      className="cm-spot glass r-28"
      role="dialog"
      aria-labelledby={title}
      data-chrome=""
      initial={reduced ? { opacity: 0 } : { y: AWAY, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      exit={reduced ? { opacity: 0 } : { y: AWAY, opacity: 0, transition: { duration: 0.2 } }}
      transition={reduced ? reducedTween : spring}
      drag="y"
      dragConstraints={{ top: 0, bottom: 0 }}
      dragElastic={{ top: 0.06, bottom: 0.9 }}
      onDragEnd={(_, { offset, velocity }) => {
        if (offset.y > 48 || (offset.y > 8 && velocity.y > 400)) onDismiss();
      }}
    >
      <div className="cm-spot__what">
        {gate ? (
          <Window gateId={gate.id} />
        ) : (
          <span className="cm-spot__art">
            {link.kind === 'friend' ? <UserRoundPlus size={28} strokeWidth={1.5} aria-hidden="true" /> : <UsersRound size={28} strokeWidth={1.5} aria-hidden="true" />}
          </span>
        )}
        {/* Read out when it appears; the focus stays where it was. */}
        <div role="status">
          <h2 id={title} className="t-headline">
            {link.kind === 'portal' ? portalName(link.gateId) : link.kind === 'friend' ? 'Codul unui prieten' : 'Un grup te cheamă'}
          </h2>
          <p className="t-footnote">{gate ? gate.story : link.kind === 'friend' ? 'Deveniți prieteni amândoi și vă puteți trimite poze.' : 'Pozele pentru grup ajung la toți din el.'}</p>
        </div>
        <button type="button" className="cm-spot__close" aria-label="Închide" onClick={onDismiss}>
          <X size={22} strokeWidth={1.75} />
        </button>
      </div>
      <Button size="lg" block onClick={go}>
        {link.kind === 'group' ? `Intră în ${link.code}` : link.kind === 'friend' ? 'Adaugă prieten' : gate?.game ? 'Joacă golf' : 'Deschide portalul'}
      </Button>
    </motion.section>
  );
}

/** What is on the other side, as on the map. */
function Window({ gateId }: { gateId: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current?.getContext('2d');
    if (!c) return;
    let live = true;
    c.drawImage(paintPortal(gateId, ART_PX), 0, 0);
    void portalPictures().then((img) => {
      // Only the middle of a picture is meant to be seen.
      if (live) drawPicture(c, img, gateId, -16, -16, ART_PX + 32);
    });
    return () => {
      live = false;
    };
  }, [gateId]);
  return <canvas ref={ref} className="cm-spot__art" width={ART_PX} height={ART_PX} aria-hidden="true" />;
}
