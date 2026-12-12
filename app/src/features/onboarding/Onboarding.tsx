import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowRight, Check, ChevronLeft, Ticket as TicketIcon } from 'lucide-react';
import type { Profile, Ticket } from '@shared/contracts';
import { NibiWordmark } from '@/assets/Logo';
import { idCode } from '@/features/friends/format';
import { useStrings } from '@/lib/i18n';
import { useSession } from '@/state/session';
import type { Lang } from '@/state/session';
import { pushDismiss } from '@/ui/dismiss';
import { Avatar, Button, IconButton, Segmented, cx, haptic, reducedTween, spring } from '@/ui';
import { LocationStep } from './LocationStep';
import { ProfileStep } from './ProfileStep';
import { strings } from './strings';
import { TicketStep } from './TicketStep';
import './onboarding.css';

type Step = 'welcome' | 'ticket' | 'profile' | 'location' | 'done';

const ORDER: readonly Step[] = ['welcome', 'ticket', 'profile', 'location', 'done'];
/** The dots count only the steps that ask for something. */
const COUNTED: readonly Step[] = ['ticket', 'profile', 'location', 'done'];

const LANGS: ReadonlyArray<{ value: Lang; label: string }> = [
  { value: 'en', label: 'English' },
  { value: 'ro', label: 'Română' },
];

/**
 * First run: welcome → scan the ticket → name and photo → location → in.
 * A ticket that already has an owner skips straight to location as that person.
 * Nothing is written to the session until the last tap, so quitting half-way
 * leaves no half-signed-in state; the ticket can simply be scanned again.
 */
export function Onboarding() {
  const t = useStrings(strings);
  const lang = useSession((s) => s.lang);
  const reduced = useReducedMotion();
  const [step, setStep] = useState<Step>('welcome');
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [restored, setRestored] = useState(false);
  const direction = useRef(1);

  const go = useCallback((next: Step) => {
    setStep((current) => {
      direction.current = ORDER.indexOf(next) >= ORDER.indexOf(current) ? 1 : -1;
      return next;
    });
  }, []);

  // Once the profile exists there is no going back: the ticket is claimed.
  const backTo: Step | null = step === 'ticket' ? 'welcome' : step === 'profile' ? 'ticket' : null;

  useEffect(() => {
    if (!backTo) return;
    return pushDismiss(() => go(backTo));
  }, [backTo, go]);

  const onTicket = useCallback(
    (next: Ticket) => {
      setTicket(next);
      setRestored(false);
      go('profile');
    },
    [go],
  );

  const onRestored = useCallback(
    (next: Ticket, owner: Profile) => {
      setTicket(next);
      setProfile(owner);
      setRestored(true);
      go('location');
    },
    [go],
  );

  const finish = () => {
    if (!profile || !ticket) return;
    haptic('success');
    useSession.getState().signIn(profile, ticket);
  };

  const counted = COUNTED.indexOf(step);
  const dx = reduced ? 0 : 28 * direction.current;

  return (
    <div className="ob">
      <header className="ob__bar">
        <div className="ob__bar-side">
          {backTo ? (
            <IconButton label={t.back} variant="plain" onClick={() => go(backTo)}>
              <ChevronLeft size={28} strokeWidth={2.2} />
            </IconButton>
          ) : null}
        </div>
        {counted >= 0 ? (
          <ol className="ob__progress" aria-label={t.stepOf(counted + 1, COUNTED.length)}>
            {COUNTED.map((s, i) => (
              <li key={s} className={cx(i < counted && 'is-done', i === counted && 'is-current')} aria-hidden="true" />
            ))}
          </ol>
        ) : (
          <span />
        )}
        <div className="ob__bar-side" />
      </header>

      <div className="ob__stage">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={step}
            className="ob__pane"
            initial={{ opacity: 0, x: dx }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -dx }}
            transition={reduced ? reducedTween : spring}
          >
            {step === 'welcome' ? (
              <div className="ob-step">
                <div className="ob-step__scroll scroll-y ob-welcome">
                  <div className="ob-welcome__hero">
                    <span className="ob-welcome__rings" aria-hidden="true">
                      <i />
                      <i />
                      <i />
                    </span>
                    <NibiWordmark height={76} pulse />
                  </div>
                  <h1 className="ob-welcome__promise t-large-title">{t.welcome.promise}</h1>
                  <p className="ob-welcome__sub t-callout t-2">{t.welcome.sub}</p>
                </div>
                <div className="ob-step__foot">
                  <Segmented options={LANGS} value={lang} onChange={(l) => useSession.getState().setLang(l)} label={t.language} size="sm" />
                  <Button block size="lg" iconRight={<ArrowRight size={20} />} onClick={() => go('ticket')}>
                    {t.welcome.start}
                  </Button>
                  <p className="ob-welcome__need t-footnote t-3">
                    <TicketIcon size={14} strokeWidth={2.2} aria-hidden="true" />
                    <span>{t.welcome.needTicket}</span>
                  </p>
                </div>
              </div>
            ) : null}

            {step === 'ticket' ? <TicketStep onTicket={onTicket} onRestored={onRestored} /> : null}

            {step === 'profile' && ticket ? (
              <ProfileStep
                ticket={ticket}
                onCreated={(created) => {
                  setProfile(created);
                  go('location');
                }}
              />
            ) : null}

            {step === 'location' ? <LocationStep welcomeBack={restored && profile ? profile.name : null} onDone={() => go('done')} /> : null}

            {step === 'done' && profile ? (
              <div className="ob-step">
                <div className="ob-step__scroll scroll-y ob-done">
                  <div className="ob-done__face">
                    <Avatar name={profile.name} photo={profile.photo} hue={profile.hue} size={112} ring />
                    <motion.span
                      className="ob-done__check"
                      initial={{ scale: 0 }}
                      animate={{ scale: 1 }}
                      transition={reduced ? reducedTween : { type: 'spring', stiffness: 420, damping: 18, delay: 0.18 }}
                      aria-hidden="true"
                    >
                      <Check size={20} strokeWidth={3.2} />
                    </motion.span>
                  </div>
                  <h1 className="t-large-title">{restored ? t.done.titleBack(profile.name) : t.done.title(profile.name)}</h1>
                  <div className="ob-id surface r-20">
                    <span className="t-caption t-2">{t.done.idLabel}</span>
                    <span className="ob-id__code t-brand t-num selectable" aria-label={profile.id}>
                      <span className="ob-id__prefix">NIBI</span>
                      {idCode(profile.id)}
                    </span>
                    <span className="t-footnote t-2">{t.done.idHint}</span>
                  </div>
                </div>
                <div className="ob-step__foot">
                  <Button block size="lg" iconRight={<ArrowRight size={20} />} onClick={finish}>
                    {t.done.open}
                  </Button>
                </div>
              </div>
            ) : null}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
