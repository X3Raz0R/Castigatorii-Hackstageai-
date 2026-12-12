import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Check, CircleAlert, Contact, Hash, Phone, QrCode, ScanLine, Search, UserPlus, Users, WifiOff } from 'lucide-react';
import type { Friend, FriendVia, Profile, UserId } from '@shared/contracts';
import { errorCode, withTimeout } from '@/features/onboarding/net';
import { ContactsError, contactsSource, matchContacts, matchPhone, readContacts } from '@/lib/contacts';
import type { ContactMatch } from '@/lib/contacts';
import { backend } from '@/lib/backend';
import { useStrings } from '@/lib/i18n';
import { QrScanner, parseQr } from '@/lib/qr';
import { useFriends } from '@/state/friends';
import { useLink } from '@/state/link';
import { useSession } from '@/state/session';
import { useUi } from '@/state/ui';
import type { SegmentedOption } from '@/ui';
import { Avatar, Button, EmptyState, ListRow, Section, Segmented, Sheet, Spinner, TextField, haptic, reducedTween } from '@/ui';
import { formatIdInput, idFromInput } from './format';
import { strings } from './strings';
import './friends.css';

type Mode = 'scan' | 'id' | 'contacts';
type AddError = 'not_nibi' | 'ticket_code' | 'gate_code' | 'self' | 'not_found' | 'offline' | 'unknown';

function toAddError(err: unknown): AddError {
  const code = errorCode(err);
  if (code === 'user_not_found') return 'not_found';
  if (code === 'offline') return 'offline';
  return 'unknown';
}

/** Where I stand with this person right now (reactive: an accept elsewhere updates it). */
function useRelation(id: UserId | null): Friend['status'] | null {
  return useFriends((s) => (id ? (s.friends.find((f) => f.profile.id === id)?.status ?? null) : null));
}

/**
 * Sends (or completes) a friend request. If they already asked me, this accepts
 * theirs instead of creating a second, crossing request.
 */
async function addFriend(id: UserId, via: FriendVia): Promise<Friend | null> {
  const store = useFriends.getState();
  const existing = store.byId(id);
  if (existing?.status === 'accepted') return existing;
  if (existing?.status === 'pending_in') {
    await withTimeout(store.respond(id, true));
    return useFriends.getState().byId(id) ?? { ...existing, status: 'accepted' };
  }
  return withTimeout(store.request(id, via));
}

function ErrorNote({ error }: { error: AddError }) {
  const t = useStrings(strings);
  return (
    <div className="fr-note fr-note--error t-footnote" role="alert">
      {error === 'offline' ? <WifiOff size={16} aria-hidden="true" /> : <CircleAlert size={16} aria-hidden="true" />}
      <span>{t.errors[error]}</span>
    </div>
  );
}

/** The big tick after a friend is added or a request is sent. */
function Success({ profile, title, body, actions }: { profile: Profile; title: string; body: string; actions: ReactNode }) {
  const reduced = useReducedMotion();
  return (
    <div className="fr-success" role="status">
      <div className="fr-success__face">
        <motion.span
          className="fr-success__burst"
          initial={reduced ? false : { scale: 0.6, opacity: 0.9 }}
          animate={{ scale: 1.9, opacity: 0 }}
          transition={reduced ? reducedTween : { duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
          aria-hidden="true"
        />
        <motion.span
          initial={reduced ? false : { scale: 0.7, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={reduced ? reducedTween : { type: 'spring', stiffness: 380, damping: 22 }}
        >
          <Avatar name={profile.name} photo={profile.photo} hue={profile.hue} size={104} ring />
        </motion.span>
        <motion.span
          className="fr-success__check"
          initial={reduced ? false : { scale: 0 }}
          animate={{ scale: 1 }}
          transition={reduced ? reducedTween : { type: 'spring', stiffness: 420, damping: 16, delay: 0.16 }}
          aria-hidden="true"
        >
          <Check size={20} strokeWidth={3.2} />
        </motion.span>
      </div>
      <h3 className="t-title">{title}</h3>
      <p className="t-callout t-2">{body}</p>
      <div className="fr-success__actions">{actions}</div>
    </div>
  );
}

function viewProfile(id: UserId) {
  const ui = useUi.getState();
  ui.close();
  ui.open({ kind: 'friend', userId: id });
}

// ───────────────────────────── scan ─────────────────────────────

function ScanPane({ onManual }: { onManual(): void }) {
  const t = useStrings(strings);
  const me = useSession((s) => s.me?.id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AddError | null>(null);
  const [added, setAdded] = useState<Profile | null>(null);

  const onScan = async (text: string) => {
    if (busy || added) return;
    const parsed = parseQr(text);
    const reject = (e: AddError) => {
      haptic('warning');
      setError(e);
    };
    if (!parsed) return reject('not_nibi');
    if (parsed.kind === 'ticket') return reject('ticket_code');
    if (parsed.kind === 'gate') return reject('gate_code');
    if (parsed.value === me) return reject('self');
    setBusy(true);
    setError(null);
    try {
      const friend = await addFriend(parsed.value, 'qr');
      haptic('success');
      setAdded(friend?.profile ?? (await backend.getProfile(parsed.value)));
    } catch (err) {
      haptic('error');
      setError(toAddError(err));
    } finally {
      setBusy(false);
    }
  };

  if (added) {
    return (
      <Success
        profile={added}
        title={t.added}
        body={t.addedBody(added.name)}
        actions={
          <>
            <Button block size="lg" onClick={() => useUi.getState().close()}>
              {t.done}
            </Button>
            <div className="fr-success__row">
              <Button variant="secondary" icon={<ScanLine size={18} />} onClick={() => setAdded(null)}>
                {t.scanAnother}
              </Button>
              <Button variant="secondary" onClick={() => viewProfile(added.id)}>
                {t.viewProfile}
              </Button>
            </div>
          </>
        }
      />
    );
  }

  return (
    <div className="fr-pane">
      <QrScanner
        className="fr-scanner"
        onResult={(text) => void onScan(text)}
        busy={busy}
        hint={busy ? t.adding : t.scanHint}
        onManual={onManual}
      />
      {error ? <ErrorNote error={error} /> : <p className="fr-foot t-footnote t-3">{t.scanMine}</p>}
    </div>
  );
}

// ───────────────────────────── id ─────────────────────────────

type Lookup = { state: 'idle' } | { state: 'busy' } | { state: 'found'; profile: Profile } | { state: 'error'; error: AddError };

function IdPane() {
  const t = useStrings(strings);
  const me = useSession((s) => s.me?.id);
  const [code, setCode] = useState('');
  const [lookup, setLookup] = useState<Lookup>({ state: 'idle' });
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<AddError | null>(null);
  const [sent, setSent] = useState<Friend | null>(null);
  const id = idFromInput(code);
  const relation = useRelation(lookup.state === 'found' ? lookup.profile.id : null);

  // Look the id up as soon as all four characters are in, so the user sees who they are adding.
  useEffect(() => {
    setSendError(null);
    if (!id) {
      setLookup({ state: 'idle' });
      return;
    }
    if (id === me) {
      setLookup({ state: 'error', error: 'self' });
      return;
    }
    let cancelled = false;
    setLookup({ state: 'busy' });
    const timer = setTimeout(() => {
      withTimeout(backend.getProfile(id))
        .then((profile) => {
          if (cancelled) return;
          setLookup(profile ? { state: 'found', profile } : { state: 'error', error: 'not_found' });
          if (!profile) haptic('warning');
        })
        .catch((err: unknown) => {
          if (!cancelled) setLookup({ state: 'error', error: toAddError(err) });
        });
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [id, me]);

  const send = async (profile: Profile) => {
    if (sending) return;
    setSending(true);
    setSendError(null);
    try {
      const friend = await addFriend(profile.id, 'id');
      haptic('success');
      setSent(friend ?? { profile, status: 'pending_out', since: Date.now() });
    } catch (err) {
      haptic('error');
      setSendError(toAddError(err));
    } finally {
      setSending(false);
    }
  };

  if (sent) {
    const accepted = sent.status === 'accepted';
    return (
      <Success
        profile={sent.profile}
        title={accepted ? t.added : t.requestSent}
        body={accepted ? t.addedBody(sent.profile.name) : t.requestSentBody(sent.profile.name)}
        actions={
          <>
            <Button block size="lg" onClick={() => useUi.getState().close()}>
              {t.done}
            </Button>
            <Button
              variant="secondary"
              icon={<UserPlus size={18} />}
              onClick={() => {
                setSent(null);
                setCode('');
              }}
            >
              {t.addFriend}
            </Button>
          </>
        }
      />
    );
  }

  return (
    <div className="fr-pane">
      <TextField
        label={t.idLabel}
        value={code}
        onChange={(v) => setCode(formatIdInput(v))}
        placeholder={t.idPlaceholder}
        hint={t.idHint}
        icon={<span className="fr-prefix t-num">NIBI-</span>}
        autoCapitalize="characters"
        autoComplete="off"
        enterKeyHint="search"
        maxLength={16}
        clearable
        autoFocus
        className="fr-idfield"
        onSubmit={() => {
          if (lookup.state === 'found' && relation === null) void send(lookup.profile);
        }}
      />

      {lookup.state === 'busy' ? (
        <div className="fr-preview surface r-20" role="status">
          <Spinner size={22} />
          <span className="t-callout t-2">{t.looking}</span>
        </div>
      ) : lookup.state === 'error' ? (
        <ErrorNote error={lookup.error} />
      ) : lookup.state === 'found' ? (
        <motion.div
          className="fr-preview surface r-20"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 380, damping: 32 }}
        >
          <Avatar name={lookup.profile.name} photo={lookup.profile.photo} hue={lookup.profile.hue} size="lg" ring />
          <div className="fr-preview__text">
            <span className="t-headline truncate">{lookup.profile.name}</span>
            <span className="t-footnote t-2 t-num">{lookup.profile.id}</span>
          </div>
          {relation === 'accepted' ? (
            <span className="fr-tag fr-tag--ok t-footnote">
              <Check size={14} strokeWidth={3} aria-hidden="true" />
              {t.alreadyFriends}
            </span>
          ) : relation === 'pending_out' ? (
            <span className="fr-tag t-footnote">{t.alreadyPending}</span>
          ) : null}
        </motion.div>
      ) : null}

      {sendError ? <ErrorNote error={sendError} /> : null}

      {lookup.state === 'found' && (relation === null || relation === 'pending_in') ? (
        <Button block size="lg" icon={<UserPlus size={20} />} busy={sending} onClick={() => void send(lookup.profile)}>
          {relation === 'pending_in' ? t.acceptTheirs : t.sendRequest}
        </Button>
      ) : lookup.state === 'found' && relation === 'accepted' ? (
        <Button block size="lg" variant="secondary" onClick={() => viewProfile(lookup.profile.id)}>
          {t.viewProfile}
        </Button>
      ) : null}
    </div>
  );
}

// ─────────────────────────── contacts ───────────────────────────

function MatchRow({ match }: { match: ContactMatch }) {
  const t = useStrings(strings);
  const relation = useRelation(match.profile.id);
  const [busy, setBusy] = useState(false);
  const p = match.profile;

  const add = async () => {
    setBusy(true);
    try {
      await addFriend(p.id, 'contacts');
      haptic('success');
    } catch (err) {
      haptic('error');
      useUi.getState().toast(t.errors[toAddError(err)], 'warn');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ListRow
      leading={<Avatar name={p.name} photo={p.photo} hue={p.hue} size="md" ring />}
      title={p.name}
      subtitle={match.contactName && match.contactName !== p.name ? t.inContacts(match.contactName) : p.id}
      trailing={
        relation === 'accepted' ? (
          <span className="fr-tag fr-tag--ok t-footnote">
            <Check size={14} strokeWidth={3} aria-hidden="true" />
          </span>
        ) : relation === 'pending_out' ? (
          <span className="fr-tag t-footnote">{t.sent}</span>
        ) : (
          <Button size="sm" icon={<UserPlus size={16} />} busy={busy} onClick={() => void add()}>
            {relation === 'pending_in' ? t.accept : t.add}
          </Button>
        )
      }
    />
  );
}

type ContactsResult = { matches: ContactMatch[]; checked: number } | null;

function ContactsPane() {
  const t = useStrings(strings);
  const me = useSession((s) => s.me?.id);
  const source = contactsSource();
  const [busy, setBusy] = useState<'book' | 'phone' | null>(null);
  const [notice, setNotice] = useState<'denied' | 'unavailable' | null>(null);
  const [error, setError] = useState<AddError | null>(null);
  const [phone, setPhone] = useState('');
  const [phoneError, setPhoneError] = useState(false);
  const [result, setResult] = useState<ContactsResult>(null);
  const alive = useRef(true);
  useEffect(
    () => () => {
      alive.current = false;
    },
    [],
  );

  const merge = (incoming: ContactMatch[], checked: number) => {
    setResult((prev) => {
      const byId = new Map((prev?.matches ?? []).map((m) => [m.profile.id, m]));
      for (const m of incoming) if (!byId.has(m.profile.id)) byId.set(m.profile.id, m);
      return {
        matches: [...byId.values()].sort((a, b) => a.profile.name.localeCompare(b.profile.name)),
        checked: (prev?.checked ?? 0) + checked,
      };
    });
  };

  const checkBook = async () => {
    if (busy) return;
    setBusy('book');
    setError(null);
    setNotice(null);
    try {
      const entries = await readContacts();
      const matches = await withTimeout(matchContacts(entries, me), 20_000);
      if (!alive.current) return;
      merge(matches, entries.reduce((n, e) => n + e.phones.length, 0));
      haptic(matches.length ? 'success' : 'light');
    } catch (err) {
      if (!alive.current) return;
      if (err instanceof ContactsError) {
        if (err.code !== 'cancelled') setNotice(err.code === 'denied' ? 'denied' : 'unavailable');
      } else {
        setError(toAddError(err));
      }
    } finally {
      if (alive.current) setBusy(null);
    }
  };

  const checkPhone = async () => {
    if (busy || phone.trim() === '') return;
    setBusy('phone');
    setError(null);
    try {
      const matches = await withTimeout(matchPhone(phone, me));
      if (!alive.current) return;
      if (matches === null) {
        setPhoneError(true);
        return;
      }
      merge(matches, 1);
      if (matches.length) {
        haptic('success');
        setPhone('');
      }
    } catch (err) {
      if (alive.current) setError(toAddError(err));
    } finally {
      if (alive.current) setBusy(null);
    }
  };

  return (
    <div className="fr-pane">
      <div className="fr-contacts-intro">
        <span className="fr-contacts-intro__icon" aria-hidden="true">
          <Contact size={24} />
        </span>
        <h3 className="t-headline">{t.contactsTitle}</h3>
        <p className="t-footnote t-2">{t.contactsBody}</p>
        {source !== 'none' && notice !== 'unavailable' ? (
          <Button block icon={<Users size={18} />} busy={busy === 'book'} disabled={busy === 'phone'} onClick={() => void checkBook()}>
            {source === 'picker' ? t.contactsPick : t.contactsButton}
          </Button>
        ) : null}
      </div>

      {notice ? (
        <div className="fr-note t-footnote" role="status">
          <CircleAlert size={16} aria-hidden="true" />
          <span>{notice === 'denied' ? t.contactsDenied : t.contactsUnavailable}</span>
        </div>
      ) : source === 'none' ? (
        <p className="fr-foot t-footnote t-3">{t.contactsUnavailable}</p>
      ) : null}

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
        autoComplete="off"
        enterKeyHint="search"
        maxLength={20}
        disabled={busy === 'book'}
        onSubmit={() => void checkPhone()}
        trailing={
          <Button size="sm" variant="secondary" icon={<Search size={16} />} busy={busy === 'phone'} disabled={phone.trim() === ''} onClick={() => void checkPhone()}>
            {t.search}
          </Button>
        }
      />

      {error ? <ErrorNote error={error} /> : null}

      {result ? (
        result.matches.length ? (
          <Section title={t.matches(result.matches.length)} footer={t.checked(result.checked)}>
            {result.matches.map((m) => (
              <MatchRow key={m.profile.id} match={m} />
            ))}
          </Section>
        ) : (
          <EmptyState compact icon={<Users />} title={t.noMatches} body={`${t.noMatchesBody} ${t.checked(result.checked)}.`} />
        )
      ) : null}
    </div>
  );
}

// ───────────────────────────── sheet ─────────────────────────────

export function AddFriendSheet() {
  const t = useStrings(strings);
  const link = useLink((s) => s.status);
  const [mode, setMode] = useState<Mode>('scan');

  const options: ReadonlyArray<SegmentedOption<Mode>> = [
    { value: 'scan', label: t.tabs.scan, icon: <QrCode size={16} /> },
    { value: 'id', label: t.tabs.id, icon: <Hash size={16} /> },
    { value: 'contacts', label: t.tabs.contacts, icon: <Contact size={16} /> },
  ];

  return (
    <Sheet detents={['92%']} title={t.addFriend} className="fr-add">
      <div className="fr-add__body">
        <Segmented<Mode> options={options} value={mode} onChange={(m) => setMode(m)} label={t.tabsLabel} block />
        {link === 'offline' ? (
          <div className="fr-note t-footnote" role="status">
            <WifiOff size={16} aria-hidden="true" />
            <span>{t.errors.offline}</span>
          </div>
        ) : null}
        {mode === 'scan' ? <ScanPane onManual={() => setMode('id')} /> : null}
        {mode === 'id' ? <IdPane /> : null}
        {mode === 'contacts' ? <ContactsPane /> : null}
      </div>
    </Sheet>
  );
}
