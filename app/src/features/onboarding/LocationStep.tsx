import { useState } from 'react';
import type { ReactNode } from 'react';
import { EyeOff, MapPin, SignalLow, Timer, Users } from 'lucide-react';
import { useStrings } from '@/lib/i18n';
import { Button, haptic } from '@/ui';
import { requestLocation } from './permissions';
import type { LocationAnswer } from './permissions';
import { strings } from './strings';

export interface LocationStepProps {
  /** Set when the profile was restored from an owned ticket. */
  welcomeBack: string | null;
  onDone(): void;
}

function Point({ icon, title, body }: { icon: ReactNode; title: string; body: string }) {
  return (
    <li className="ob-point">
      <span className="ob-point__icon" aria-hidden="true">
        {icon}
      </span>
      <span className="ob-point__text">
        <span className="t-headline">{title}</span>
        <span className="t-footnote t-2">{body}</span>
      </span>
    </li>
  );
}

/** Explains, in plain words, what sharing location means before the system prompt appears. */
export function LocationStep({ welcomeBack, onDone }: LocationStepProps) {
  const t = useStrings(strings).location;
  const [asking, setAsking] = useState(false);
  const [answer, setAnswer] = useState<LocationAnswer | null>(null);

  const ask = async () => {
    setAsking(true);
    const result = await requestLocation();
    setAsking(false);
    if (result === 'granted') {
      haptic('success');
      onDone();
      return;
    }
    haptic('warning');
    setAnswer(result);
  };

  const refused = answer === 'denied' || answer === 'unavailable';

  return (
    <div className="ob-step">
      <div className="ob-step__scroll scroll-y">
        <div className="ob-pin" aria-hidden="true">
          <span className="ob-pin__ring" />
          <span className="ob-pin__dot">
            <MapPin size={26} strokeWidth={2.2} />
          </span>
        </div>
        <div className="ob-head">
          <h1 className="t-large-title">{welcomeBack ? t.titleBack(welcomeBack) : t.title}</h1>
          <p className="t-callout t-2">{t.sub}</p>
        </div>

        <ul className="ob-points">
          <Point icon={<Users size={20} />} title={t.points.who.title} body={t.points.who.body} />
          <Point icon={<Timer size={20} />} title={t.points.when.title} body={t.points.when.body} />
          <Point icon={<SignalLow size={20} />} title={t.points.cost.title} body={t.points.cost.body} />
          <Point icon={<EyeOff size={20} />} title={t.points.off.title} body={t.points.off.body} />
        </ul>

        {refused ? (
          <div className="ob-note ob-note--warn" role="alert">
            <MapPin size={18} aria-hidden="true" />
            <p className="t-footnote">{answer === 'denied' ? t.denied : t.unavailable}</p>
          </div>
        ) : null}
      </div>

      <div className="ob-step__foot">
        <Button block size="lg" busy={asking} onClick={() => void ask()}>
          {refused ? t.retry : t.allow}
        </Button>
        <Button variant="ghost" size="sm" disabled={asking} onClick={onDone}>
          {refused ? t.continueAnyway : t.skip}
        </Button>
      </div>
    </div>
  );
}
