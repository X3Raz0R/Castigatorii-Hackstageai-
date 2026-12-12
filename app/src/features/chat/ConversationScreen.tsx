import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronDown, CircleAlert, MessageCircle, Phone, SignalLow, Video, WifiOff } from 'lucide-react';
import { LOCATION_STALE_MS } from '@shared/contracts';
import type { CallMedia, Message } from '@shared/contracts';
import { useLang, useStrings } from '@/lib/i18n';
import { useCall } from '@/state/call';
import { useChat } from '@/state/chat';
import { useFriends } from '@/state/friends';
import { useLink } from '@/state/link';
import { useSession } from '@/state/session';
import { useUi } from '@/state/ui';
import { Button, EmptyState, IconButton, Screen, cx, haptic, spring } from '@/ui';
import { MessageGroup } from './Bubbles';
import { Composer } from './Composer';
import { ConvAvatar } from './ConvAvatar';
import { PhotoViewer } from './PhotoViewer';
import { SharePinSheet } from './SharePinSheet';
import { convInfo, useProfiles } from './profiles';
import { strings } from './strings';
import { buildTimeline, dayLabel, firstName } from './timeline';
import { useKeyboard } from './useKeyboard';
import { stopVoice } from './voicePlayer';
import './chat.css';

const NO_MESSAGES: Message[] = [];
const NO_MEMBERS: string[] = [];
const NOTHING_FRESH: ReadonlySet<string> = new Set();

/** Closer to the bottom than this counts as "reading the latest". */
const PINNED_PX = 72;
/** Further than this and the jump-to-latest button appears. */
const JUMP_PX = 280;
/** More new messages than this in one update is a sync, not a conversation: no entrance animation. */
const MAX_ANIMATED = 3;

type LoadState = 'loading' | 'ready' | 'error';

export function ConversationScreen({ convId }: { convId: string }) {
  const t = useStrings(strings);
  const lang = useLang();
  const me = useSession((s) => s.me?.id ?? null);
  const conv = useChat((s) => s.conversations.find((c) => c.id === convId));
  const messages = useChat((s) => s.messages[convId]) ?? NO_MESSAGES;
  const link = useLink((s) => s.status);
  const keyboard = useKeyboard();

  const memberIds = conv?.memberIds ?? NO_MEMBERS;
  const profiles = useProfiles(memberIds);
  const info = useMemo(
    () =>
      conv
        ? convInfo(conv, me, profiles, conv.kind === 'group' ? t.group : t.unknown)
        : { title: t.conversation, peerId: null, others: [] },
    [conv, me, profiles, t],
  );
  const isGroup = conv?.kind === 'group';
  const peerFix = useFriends((s) => (info.peerId ? s.fixes[info.peerId] : undefined));

  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [sharing, setSharing] = useState(false);
  const [viewing, setViewing] = useState<Message | null>(null);
  const [unseen, setUnseen] = useState(0);
  const [showJump, setShowJump] = useState(false);

  // ── loading ──
  const load = useCallback(() => {
    setLoadState((s) => (s === 'ready' ? s : 'loading'));
    useChat
      .getState()
      .loadMessages(convId)
      .then(
        () => setLoadState('ready'),
        () => setLoadState((s) => (s === 'ready' ? s : 'error')),
      );
  }, [convId]);

  useEffect(() => {
    useChat.getState().setActive(convId);
    load();
    return () => {
      if (useChat.getState().activeConvId === convId) useChat.getState().setActive(null);
      stopVoice();
    };
  }, [convId, load]);

  // Back from a dead zone: fetch what was missed (and recover a first load that failed).
  const lastLink = useRef(link);
  useEffect(() => {
    const was = lastLink.current;
    lastLink.current = link;
    if (was === 'offline' && link !== 'offline') load();
  }, [link, load]);

  // ── scrolling: stay at the bottom unless the user has scrolled up to read ──
  const scroller = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  const started = useRef(false);
  const seen = useRef({ count: 0, lastId: null as string | null });
  const known = useRef<Set<string>>(new Set());

  const toBottom = useCallback((smooth: boolean) => {
    const el = scroller.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
  }, []);

  const onScroll = (): void => {
    const el = scroller.current;
    if (!el) return;
    const gap = el.scrollHeight - el.scrollTop - el.clientHeight;
    pinned.current = gap < PINNED_PX;
    setShowJump(gap > JUMP_PX);
    if (pinned.current) setUnseen(0);
  };

  // Which bubbles spring in: only the few that arrive while the screen is open.
  let fresh = NOTHING_FRESH;
  if (started.current) {
    const added = messages.filter((m) => !known.current.has(m.id));
    if (added.length > 0 && added.length <= MAX_ANIMATED) fresh = new Set(added.map((m) => m.id));
  }

  useLayoutEffect(() => {
    const last = messages[messages.length - 1];
    const before = seen.current;
    seen.current = { count: messages.length, lastId: last?.id ?? null };
    for (const m of messages) known.current.add(m.id);

    if (!started.current) {
      if (messages.length === 0) return;
      started.current = true;
      toBottom(false);
      return;
    }
    const appended = messages.length > before.count && last !== undefined && last.id !== before.lastId;
    if (appended && last.senderId !== me && !pinned.current) {
      // Reading older messages: do not yank the list, just say something arrived.
      setUnseen((n) => n + (messages.length - before.count));
      return;
    }
    if (appended && last.senderId === me) pinned.current = true;
    if (pinned.current) toBottom(false);
  }, [messages, me, toBottom]);

  // Anything that changes the layout (keyboard, a growing composer, a status
  // line appearing) keeps the latest message in view while pinned.
  useEffect(() => {
    const el = scroller.current;
    const content = inner.current;
    if (!el || !content) return;
    const ro = new ResizeObserver(() => {
      if (pinned.current) el.scrollTop = el.scrollHeight;
    });
    ro.observe(el);
    ro.observe(content);
    return () => ro.disconnect();
  }, []);

  // Incoming messages on the open conversation are read as they arrive.
  const lastId = messages[messages.length - 1]?.id;
  useEffect(() => {
    if (lastId && !document.hidden) useChat.getState().markRead(convId);
  }, [lastId, convId]);

  // ── derived ──
  const timeline = useMemo(() => buildTimeline(messages, me), [messages, me]);
  const now = Date.now();

  /** My messages still on this phone, split by what they are waiting for. */
  const waiting = useMemo(() => {
    let all = 0;
    let media = 0;
    for (const m of messages) {
      if (m.senderId !== me || (m.status !== 'queued' && m.status !== 'sending')) continue;
      all += 1;
      if (m.body.kind === 'photo' || m.body.kind === 'voice') media += 1;
    }
    return { all, media };
  }, [messages, me]);

  let banner: string | null = null;
  if (link === 'offline') banner = waiting.all > 0 ? t.bannerOfflineQueued(waiting.all) : t.bannerOffline;
  else if (link === 'weak') banner = waiting.media > 0 ? t.bannerWeakQueued(waiting.media) : t.bannerWeak;

  const call = (media: CallMedia): void => {
    if (!info.peerId) return;
    haptic('medium');
    useCall.getState().start(info.peerId, media);
    // The call screen may also be opened by the call host; `open` ignores the duplicate.
    useUi.getState().open({ kind: 'call' });
  };

  const canCall = conv?.kind === 'dm' && info.peerId !== null && info.peerId !== me;

  let subtitle: string;
  if (isGroup) subtitle = t.members(memberIds.length);
  else if (peerFix && now - peerFix.ts < LOCATION_STALE_MS) subtitle = t.onMapNow;
  else subtitle = info.peerId ?? '';

  const header = (
    <button
      type="button"
      className="chat-head"
      aria-label={!isGroup && info.peerId ? `${info.title}. ${t.openProfile}` : info.title}
      onClick={() => {
        if (!isGroup && info.peerId && info.peerId !== me) useUi.getState().open({ kind: 'friend', userId: info.peerId });
      }}
    >
      {conv ? <ConvAvatar conv={conv} others={info.others} profiles={profiles} title={info.title} size={34} /> : null}
      <span className="chat-head__text">
        <span className="t-headline truncate">{info.title}</span>
        {subtitle ? <span className="chat-head__sub truncate t-num">{subtitle}</span> : null}
      </span>
    </button>
  );

  const viewingSender = viewing
    ? viewing.senderId === me
      ? t.you
      : firstName(profiles[viewing.senderId]?.name ?? '') || viewing.senderId
    : '';

  return (
    <Screen
      scroll={false}
      padded={false}
      center={header}
      ariaLabel={info.title}
      right={
        canCall ? (
          <>
            <IconButton label={t.audioCall} variant="plain" onClick={() => call('audio')}>
              <Phone size={21} strokeWidth={2.2} />
            </IconButton>
            <IconButton label={t.videoCall} variant="plain" onClick={() => call('video')}>
              <Video size={23} strokeWidth={2.2} />
            </IconButton>
          </>
        ) : null
      }
    >
      <div className="chat-conv" style={keyboard.inset > 0 ? { paddingBottom: keyboard.inset } : undefined}>
        <AnimatePresence initial={false}>
          {banner ? (
            <motion.div
              key="banner"
              className={cx('chat-banner', `chat-banner--${link}`)}
              role="status"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={spring}
            >
              <div className="chat-banner__row t-footnote">
                {link === 'offline' ? (
                  <WifiOff size={15} strokeWidth={2.3} aria-hidden="true" />
                ) : (
                  <SignalLow size={16} strokeWidth={2.3} aria-hidden="true" />
                )}
                <span>{banner}</span>
              </div>
            </motion.div>
          ) : null}
        </AnimatePresence>

        <div className="chat-conv__body">
          <div ref={scroller} className="chat-conv__list scroll-y" onScroll={onScroll}>
            <div ref={inner} className="chat-conv__inner">
              {messages.length === 0 ? (
                <div className="chat-conv__state">
                  {loadState === 'loading' ? (
                    <EmptyState busy title={t.loadingMessages} />
                  ) : loadState === 'error' ? (
                    <EmptyState
                      tone={link === 'offline' ? 'offline' : 'error'}
                      icon={link === 'offline' ? <WifiOff /> : <CircleAlert />}
                      title={link === 'offline' ? t.offlineTitle : t.messagesErrorTitle}
                      body={t.messagesOfflineBody}
                      action={
                        <Button variant="secondary" onClick={load}>
                          {t.retry}
                        </Button>
                      }
                    />
                  ) : (
                    <EmptyState
                      icon={<MessageCircle />}
                      title={isGroup ? t.emptyGroupTitle : t.emptyConvTitle(firstName(info.title) || info.title)}
                      body={t.emptyConvBody}
                    />
                  )}
                </div>
              ) : (
                timeline.map((item) =>
                  item.type === 'day' ? (
                    <div key={item.key} className="chat-day t-caption" role="separator">
                      {dayLabel(item.ts, now, lang, t)}
                    </div>
                  ) : (
                    <MessageGroup
                      key={item.key}
                      group={item}
                      showSender={isGroup}
                      profile={profiles[item.senderId]}
                      link={link}
                      lang={lang}
                      t={t}
                      fresh={fresh}
                      onOpenPhoto={setViewing}
                    />
                  ),
                )
              )}
            </div>
          </div>

          <AnimatePresence>
            {showJump || unseen > 0 ? (
              <motion.button
                key="jump"
                type="button"
                className={cx('chat-jump glass t-footnote', unseen > 0 && 'has-new')}
                aria-label={unseen > 0 ? t.newMessages(unseen) : t.jumpToLatest}
                initial={{ opacity: 0, y: 12, scale: 0.9 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 12, scale: 0.9 }}
                transition={spring}
                onClick={() => {
                  haptic('light');
                  pinned.current = true;
                  setUnseen(0);
                  toBottom(true);
                }}
              >
                <ChevronDown size={18} strokeWidth={2.6} aria-hidden="true" />
                {unseen > 0 ? <span className="t-num">{t.newMessages(unseen)}</span> : null}
              </motion.button>
            ) : null}
          </AnimatePresence>
        </div>

        <Composer convId={convId} keyboardOpen={keyboard.open} onShare={() => setSharing(true)} />
      </div>

      <AnimatePresence>
        {sharing ? <SharePinSheet key="share" convId={convId} onClose={() => setSharing(false)} /> : null}
        {viewing ? (
          <PhotoViewer key="viewer" message={viewing} senderName={viewingSender} onClose={() => setViewing(null)} />
        ) : null}
      </AnimatePresence>
    </Screen>
  );
}
