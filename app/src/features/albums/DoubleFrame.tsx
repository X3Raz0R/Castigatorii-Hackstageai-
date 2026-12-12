import { useState } from 'react';
import type { CSSProperties } from 'react';
import type { Shot } from '@shared/v2';
import { cx, haptic } from '@/ui';
import { InsetSquare } from './InsetSquare';
import { TOP_LEFT } from './place';
import type { Place } from './place';
import { ShotImage } from './ShotImage';

export interface DoubleFrameProps {
  shot: Shot;
  /** False for neighbours in a pager: videos wait. */
  active?: boolean;
  /** Where the camera showed it, so a photo just taken does not move. Otherwise in the middle. */
  asTaken?: boolean;
  /** The square was moved. */
  onPlace?(at: Place): void;
}

/** A whole shot, as large as the screen allows. A Double gets its second view: drag it anywhere, tap to swap. */
export function DoubleFrame({ shot, active = true, asTaken, onPlace }: DoubleFrameProps) {
  const [swapped, setSwapped] = useState(false);
  const [at, setAt] = useState(shot.insetAt ?? TOP_LEFT);
  return (
    <div className={cx('fr', asTaken && shot.h > shot.w && 'fr--taken')} style={{ '--ar': shot.w / shot.h } as CSSProperties}>
      <div className="fr__pic">
        <ShotImage shot={shot} eager playing={active} sound className="al-frame__main" />
        {shot.double ? <ShotImage shot={shot} part="inset" eager className={cx('al-frame__other', swapped && 'is-front')} /> : null}
      </div>
      {shot.double ? (
        <InsetSquare
          at={at}
          label="Schimbă între cele două camere"
          onPlace={(next) => {
            setAt(next);
            onPlace?.(next);
          }}
          onTap={() => {
            haptic('selection');
            setSwapped((s) => !s);
          }}
        >
          <ShotImage shot={shot} part="inset" eager />
          <ShotImage shot={shot} part="main" eager className={cx('al-inset__swap', swapped && 'is-front')} />
        </InsetSquare>
      ) : null}
    </div>
  );
}
