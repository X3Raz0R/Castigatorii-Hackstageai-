import { useState } from 'react';
import { motion } from 'motion/react';
import { ArrowDown, ArrowUp, Copy, EyeOff, Languages, LogOut, Server, Users, Video } from 'lucide-react';
import type { LinkStatus } from '@shared/contracts';
import { NibiWordmark } from '@/assets/Logo';
import { backend } from '@/lib/backend';
import { useStrings } from '@/lib/i18n';
import { useLink } from '@/state/link';
import { useSession } from '@/state/session';
import { useUi } from '@/state/ui';
import { Avatar, Button, Chip, ListRow, Section, Segmented, Sheet, Switch, formatBytes, spring } from '@/ui';
import type { ChipTone } from '@/ui';
import { strings } from './strings';

const LINK_TONE: Record<LinkStatus, ChipTone> = { online: 'ok', weak: 'warn', offline: 'neutral' };

type Simulated = 'auto' | LinkStatus;

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function SettingsSheet() {
  const t = useStrings(strings);
  const me = useSession((s) => s.me);
  const ticket = useSession((s) => s.ticket);
  const lang = useSession((s) => s.lang);
  const invisible = useSession((s) => s.invisible);
  const demoCrowd = useSession((s) => s.demoCrowd);
  const status = useLink((s) => s.status);
  const usage = useLink((s) => s.usage);
  const override = useLink((s) => s.override);

  const [confirming, setConfirming] = useState(false);
  const [leaving, setLeaving] = useState(false);

  const total = usage.bytesUp + usage.bytesDown;
  const since = new Date(usage.since).toLocaleTimeString(lang === 'ro' ? 'ro-RO' : 'en-GB', {
    hour: '2-digit',
    minute: '2-digit',
  });

  const copyId = async () => {
    if (!me) return;
    const ok = await copyText(me.id);
    useUi.getState().toast(ok ? t.copied : t.copyFailed, ok ? 'ok' : 'warn');
  };

  const toggleInvisible = (next: boolean) => {
    useSession.getState().setInvisible(next);
    useUi.getState().toast(next ? t.invisibleToastOn : t.invisibleToastOff, 'info');
  };

  const openStageCam = () => {
    const ui = useUi.getState();
    // Replace rather than stack: leaving the camera should land on the map, not back in settings.
    ui.close();
    ui.open({ kind: 'stageCam' });
  };

  const signOut = async () => {
    setLeaving(true);
    try {
      // The session store's signOut is synchronous today; awaiting keeps this correct if it grows.
      await Promise.resolve(useSession.getState().signOut());
      const ui = useUi.getState();
      ui.closeAll();
      ui.setTab('map');
    } finally {
      setLeaving(false);
    }
  };

  return (
    <Sheet detents={['92%']} ariaLabel={t.title}>
      <div className="nb-settings">
        {me ? (
          <header className="nb-settings__profile">
            <Avatar name={me.name} photo={me.photo} hue={me.hue} size={88} ring />
            <h2 className="t-title nb-settings__name selectable">{me.name}</h2>
            <div className="nb-settings__ids">
              <Chip onPress={copyId} ariaLabel={`${t.copyId}: ${me.id}`} icon={<Copy />}>
                <span className="t-num nb-settings__id">{me.id}</span>
              </Chip>
              {ticket ? <Chip tone="accent">{t.tier[ticket.tier]}</Chip> : null}
            </div>
          </header>
        ) : null}

        <Section title={t.preferences}>
          <ListRow
            leading={<Languages />}
            title={t.language}
            trailing={
              <Segmented
                label={t.languageAria}
                size="sm"
                block={false}
                value={lang}
                onChange={(next) => useSession.getState().setLang(next)}
                options={[
                  { value: 'en', label: 'EN', ariaLabel: 'English' },
                  { value: 'ro', label: 'RO', ariaLabel: 'Română' },
                ]}
              />
            }
          />
          <ListRow
            leading={<EyeOff />}
            title={t.invisible}
            subtitle={invisible ? t.invisibleOn : t.invisibleOff}
            trailing={<Switch label={t.invisible} checked={invisible} onChange={toggleInvisible} />}
          />
          <ListRow
            leading={<Users />}
            title={t.demoCrowd}
            subtitle={t.demoCrowdHint}
            trailing={
              <Switch label={t.demoCrowd} checked={demoCrowd} onChange={(next) => useSession.getState().setDemoCrowd(next)} />
            }
          />
        </Section>

        <Section title={t.connection} footer={t.connectionFooter}>
          <div className="nb-usage">
            <div className="nb-usage__head">
              <span className="t-footnote t-2">{t.used}</span>
              <Chip size="sm" tone={LINK_TONE[status]} dot pulse={status === 'weak'}>
                {t.link[status]}
              </Chip>
            </div>
            <p className="nb-usage__total t-brand t-num" aria-live="off">
              {formatBytes(total)}
            </p>
            <div className="nb-usage__split">
              <span className="nb-usage__stat">
                <ArrowUp size={14} strokeWidth={2.6} aria-hidden="true" />
                <span className="t-footnote t-2">{t.up}</span>
                <span className="t-footnote t-num">{formatBytes(usage.bytesUp)}</span>
              </span>
              <span className="nb-usage__stat">
                <ArrowDown size={14} strokeWidth={2.6} aria-hidden="true" />
                <span className="t-footnote t-2">{t.down}</span>
                <span className="t-footnote t-num">{formatBytes(usage.bytesDown)}</span>
              </span>
              <span className="t-footnote t-3 t-num nb-usage__since">{t.since(since)}</span>
            </div>
            <p className="t-footnote t-2 nb-usage__hint">{t.linkHint[status]}</p>
          </div>
          <ListRow leading={<Server />} title={t.backend} value={t.backendKind[backend.kind]} />
          <div className="nb-settings__simulate">
            <span className="t-footnote t-2">{t.simulate}</span>
            <Segmented<Simulated>
              label={t.simulateAria}
              size="sm"
              value={override ?? 'auto'}
              onChange={(next) => useLink.getState().setOverride(next === 'auto' ? null : next)}
              options={[
                { value: 'auto', label: t.simulateAuto },
                { value: 'online', label: t.simulateOnline },
                { value: 'weak', label: t.simulateWeak },
                { value: 'offline', label: t.simulateOffline },
              ]}
            />
          </div>
        </Section>

        <Section title={t.crew}>
          <ListRow leading={<Video />} title={t.stageCam} subtitle={t.stageCamHint} onPress={openStageCam} />
        </Section>

        <Section>
          {confirming ? (
            <motion.div
              className="nb-settings__confirm"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={spring}
              role="alertdialog"
              aria-label={t.signOutConfirm}
            >
              <p className="t-headline">{t.signOutConfirm}</p>
              <p className="t-footnote t-2">{t.signOutBody}</p>
              <div className="nb-settings__confirm-actions">
                <Button variant="secondary" block disabled={leaving} onClick={() => setConfirming(false)}>
                  {t.cancel}
                </Button>
                <Button variant="destructive" block busy={leaving} onClick={signOut}>
                  {t.signOut}
                </Button>
              </div>
            </motion.div>
          ) : (
            <ListRow leading={<LogOut />} title={t.signOut} tone="destructive" onPress={() => setConfirming(true)} />
          )}
        </Section>

        <footer className="nb-settings__foot">
          <NibiWordmark height={22} />
          <span className="t-footnote t-3">{t.tagline}</span>
        </footer>
      </div>
    </Sheet>
  );
}
