import { useEffect, useState } from 'react';
import { animate, motion, useMotionValue, useReducedMotion } from 'motion/react';
import { ArrowUpFromLine, ChevronLeft, Download } from 'lucide-react';
import { gateById } from '@/data/gates';
import { useNearbyPortal } from '@/state/nearby';
import { useShots } from '@/state/shots';
import { useUi } from '@/state/ui';
import { Button, IconButton, haptic, reducedTween, springFirm, useViewportWidth } from '@/ui';
import { DoubleFrame } from './DoubleFrame';
import { FullBleed } from './FullBleed';
import { clock, dayLabel } from './layout';
import { saveShot } from './save';

/** Full-bleed, swipe left and right between shots, pull down to close. */
export function ViewerScreen({ shotIds, index }: { shotIds: string[]; index: number }) {
  const { close, open, toast } = useUi.getState();
  const all = useShots((s) => s.shots);
  const [at, setAt] = useState(index);
  const [chrome, setChrome] = useState(true);
  const [saving, setSaving] = useState(false);
  const w = useViewportWidth();
  const reduced = useReducedMotion();
  const near = useNearbyPortal();
  const x = useMotionValue(-index * w);
  const y = useMotionValue(0);
  const tween = reduced ? reducedTween : springFirm;
  const covered = useUi((s) => s.overlays[s.overlays.length - 1]?.kind !== 'viewer');

  useEffect(() => {
    x.set(-at * w);
  }, [w]);

  const shot = all.find((s) => s.id === shotIds[at]);
  useEffect(() => {
    if (!shot) close();
  }, [shot]);
  if (!shot) return null;

  const go = (next: number, velocity: number) => {
    const to = Math.max(0, Math.min(shotIds.length - 1, next));
    if (to !== at) haptic('selection');
    setAt(to);
    animate(x, -to * w, reduced ? reducedTween : { ...springFirm, velocity });
  };

  const save = async () => {
    setSaving(true);
    try {
      await saveShot(shot);
      toast('Salvat în galerie', 'ok');
    } catch {
      toast('Nu am putut salva. Verifică accesul la galerie.', 'warn');
    } finally {
      setSaving(false);
    }
  };

  return (
    <FullBleed onBack={close} label="Poză pe tot ecranul">
      <motion.div
        className="al-pager"
        style={{ x, y }}
        drag
        dragDirectionLock
        dragMomentum={false}
        dragConstraints={{ left: -(shotIds.length - 1) * w, right: 0, top: 0, bottom: 0 }}
        dragElastic={{ left: 0.25, right: 0.25, top: 0.1, bottom: 0.9 }}
        onTap={() => setChrome((c) => !c)}
        onDragEnd={(_, info) => {
          const vertical = Math.abs(info.offset.y) > Math.abs(info.offset.x);
          if (vertical) {
            if (info.offset.y > 120 || (info.offset.y > 30 && info.velocity.y > 600)) {
              haptic('light');
              close();
            } else animate(y, 0, tween);
            return;
          }
          const flick = Math.abs(info.velocity.x) > 350 && Math.sign(info.velocity.x) === Math.sign(info.offset.x);
          const far = Math.abs(info.offset.x) > w * 0.4;
          go(at + (flick || far ? -Math.sign(info.offset.x) : 0), info.velocity.x);
        }}
      >
        {[at - 1, at, at + 1].map((i) => {
          const s = all.find((x2) => x2.id === shotIds[i]);
          return s ? (
            <div key={s.id} className="al-page" style={{ left: i * w, width: w }}>
              <DoubleFrame shot={s} active={i === at && !covered} top={96} bottom={120} />
            </div>
          ) : null;
        })}
      </motion.div>

      <motion.div className="al-chrome" initial={false} animate={{ opacity: chrome ? 1 : 0 }} transition={reducedTween} inert={!chrome}>
        <header className="al-chrome__top">
          <IconButton label="Înapoi" variant="plain" onClick={close}>
            <ChevronLeft size={28} strokeWidth={2} />
          </IconButton>
          <div className="al-chrome__who">
            <p className="t-headline truncate">{shot.authorName || 'Fără nume'}</p>
            <p className="t-footnote t-num al-chrome__when">
              {dayLabel(shot.takenAt)}, {clock(shot.takenAt)}
            </p>
          </div>
          <IconButton label="Salvează în galerie" variant="plain" busy={saving} onClick={() => void save()}>
            <Download size={24} strokeWidth={1.8} />
          </IconButton>
        </header>
        <footer className="al-chrome__foot">
          <Button size="lg" block icon={<ArrowUpFromLine />} onClick={() => open({ kind: 'throw', shotId: shot.id, gateId: near?.gateId ?? '' })}>
            {near ? `Aruncă pe Portal ${gateById(near.gateId)?.name ?? ''}` : 'Aruncă pe portal'}
          </Button>
        </footer>
      </motion.div>
    </FullBleed>
  );
}
