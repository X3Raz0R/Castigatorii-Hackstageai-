import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { AnimatePresence } from 'motion/react';
import { Camera, CircleAlert, ImagePlus, Lock, Phone, Trash2, WifiOff } from 'lucide-react';
import type { Profile, Ticket } from '@shared/contracts';
import { backend } from '@/lib/backend';
import { hashPhone } from '@/lib/hash';
import { useStrings } from '@/lib/i18n';
import { cameraUnavailable } from '@/lib/qr';
import { useUi } from '@/state/ui';
import { Avatar, Button, Spinner, TextField } from '@/ui';
import { errorCode, withTimeout } from './net';
import { avatarFromFile } from './photo';
import { SelfieCamera } from './SelfieCamera';
import { strings } from './strings';

export interface ProfileStepProps {
  ticket: Ticket;
  onCreated(profile: Profile): void;
}

type ProfileError = 'offline' | 'ticket_used' | 'ticket_invalid' | 'unknown';

const NAME_MAX = 24;

/** Same hue for the preview ring every time this ticket is used; the real hue comes with the id. */
function previewHue(seed: string): number {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return h % 360;
}

export function ProfileStep({ ticket, onCreated }: ProfileStepProps) {
  const t = useStrings(strings).profile;
  const [name, setName] = useState('');
  const [photo, setPhoto] = useState('');
  const [phone, setPhone] = useState('');
  const [nameError, setNameError] = useState(false);
  const [phoneError, setPhoneError] = useState(false);
  const [error, setError] = useState<ProfileError | null>(null);
  const [busy, setBusy] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [camera, setCamera] = useState(false);
  const pickRef = useRef<HTMLInputElement>(null);
  const captureRef = useRef<HTMLInputElement>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const cleanName = name.trim().replace(/\s+/g, ' ');

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // picking the same file again must fire a change
    if (!file) return;
    setPhotoBusy(true);
    try {
      const dataUrl = await avatarFromFile(file);
      if (alive.current) setPhoto(dataUrl);
    } catch {
      useUi.getState().toast(t.photoFailed, 'warn');
    } finally {
      if (alive.current) setPhotoBusy(false);
    }
  };

  const takeSelfie = () => {
    // No live camera (plain-http page, desktop without one): hand over to the system camera/picker.
    if (cameraUnavailable()) captureRef.current?.click();
    else setCamera(true);
  };

  const submit = async () => {
    if (busy) return;
    if (cleanName.length < 2) {
      setNameError(true);
      return;
    }
    let phoneHash: string | undefined;
    if (phone.trim() !== '') {
      const hash = await hashPhone(phone);
      if (!hash) {
        setPhoneError(true);
        return;
      }
      phoneHash = hash;
    }
    setBusy(true);
    setError(null);
    try {
      const profile = await withTimeout(
        backend.createProfile({ name: cleanName, photo, ticketCode: ticket.code, ...(phoneHash ? { phoneHash } : {}) }),
      );
      if (alive.current) onCreated(profile);
    } catch (err) {
      if (!alive.current) return;
      const code = errorCode(err);
      setError(code === 'offline' || code === 'ticket_used' || code === 'ticket_invalid' ? code : 'unknown');
    } finally {
      if (alive.current) setBusy(false);
    }
  };

  return (
    <div className="ob-step">
      <div className="ob-step__scroll scroll-y">
        <div className="ob-head">
          <h1 className="t-large-title">{t.title}</h1>
          <p className="t-callout t-2">{t.sub}</p>
        </div>

        <div className="ob-photo">
          <button type="button" className="ob-photo__face" onClick={takeSelfie} aria-label={photo ? t.selfie : t.photoAdd} disabled={busy}>
            <Avatar name={cleanName || '?'} photo={photo} hue={previewHue(ticket.code)} size={112} ring />
            {photoBusy ? (
              <span className="ob-photo__busy">
                <Spinner size={24} />
              </span>
            ) : (
              <span className="ob-photo__badge" aria-hidden="true">
                <Camera size={16} strokeWidth={2.4} />
              </span>
            )}
          </button>
          <div className="ob-photo__actions">
            <Button size="sm" variant="secondary" icon={<Camera size={16} />} onClick={takeSelfie} disabled={busy}>
              {t.selfie}
            </Button>
            <Button size="sm" variant="secondary" icon={<ImagePlus size={16} />} onClick={() => pickRef.current?.click()} disabled={busy}>
              {t.choose}
            </Button>
          </div>
          {photo ? (
            <Button size="sm" variant="ghost" icon={<Trash2 size={15} />} onClick={() => setPhoto('')} disabled={busy}>
              {t.remove}
            </Button>
          ) : (
            <p className="t-footnote t-3">{t.photoHint}</p>
          )}
          <input ref={pickRef} type="file" accept="image/*" hidden onChange={(e) => void onFile(e)} />
          <input ref={captureRef} type="file" accept="image/*" capture="user" hidden onChange={(e) => void onFile(e)} />
        </div>

        <div className="ob-form">
          <TextField
            label={t.nameLabel}
            value={name}
            onChange={(v) => {
              setName(v);
              if (nameError) setNameError(false);
            }}
            placeholder={t.namePlaceholder}
            error={nameError ? t.nameShort : undefined}
            autoCapitalize="words"
            autoComplete="given-name"
            enterKeyHint="next"
            maxLength={NAME_MAX}
            disabled={busy}
          />
          <TextField
            label={t.phoneLabel}
            value={phone}
            onChange={(v) => {
              setPhone(v);
              if (phoneError) setPhoneError(false);
            }}
            placeholder={t.phonePlaceholder}
            error={phoneError ? t.phoneInvalid : undefined}
            icon={<Phone size={18} />}
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            enterKeyHint="done"
            maxLength={20}
            disabled={busy}
            onSubmit={() => void submit()}
          />
          <p className="ob-privacy t-footnote">
            <Lock size={14} strokeWidth={2.4} aria-hidden="true" />
            <span>{t.phoneHint}</span>
          </p>
        </div>

        {error ? (
          <div className="ob-note ob-note--error" role="alert">
            {error === 'offline' ? <WifiOff size={18} aria-hidden="true" /> : <CircleAlert size={18} aria-hidden="true" />}
            <p className="t-footnote">{t.errors[error]}</p>
          </div>
        ) : null}
      </div>

      <div className="ob-step__foot">
        <Button block size="lg" busy={busy} disabled={cleanName.length < 2 || photoBusy} onClick={() => void submit()}>
          {t.continue}
        </Button>
      </div>

      <AnimatePresence>
        {camera ? (
          <SelfieCamera
            key="selfie"
            onCapture={(dataUrl) => {
              setPhoto(dataUrl);
              setCamera(false);
            }}
            onCancel={() => setCamera(false)}
            onFailed={() => {
              setCamera(false);
              useUi.getState().toast(t.photoFailed, 'warn');
            }}
          />
        ) : null}
      </AnimatePresence>
    </div>
  );
}
