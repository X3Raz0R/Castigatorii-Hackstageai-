import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { AnimatePresence } from "motion/react";
import {
  Camera,
  CircleAlert,
  Clock,
  MapPin,
  MessageCircle,
  Mic,
  Search,
  SquarePen,
  WifiOff,
} from "lucide-react";
import type { Conversation, Message, UserId } from "@shared/contracts";
import { useLang, useStrings } from "@/lib/i18n";
import { useChat } from "@/state/chat";
import { useLink } from "@/state/link";
import { useSession } from "@/state/session";
import { useUi } from "@/state/ui";
import {
  Button,
  EmptyState,
  IconButton,
  Screen,
  TextField,
  cx,
  haptic,
} from "@/ui";
import { ConvAvatar } from "./ConvAvatar";
import { NewChatSheet } from "./NewChatSheet";
import { convInfo, useProfiles } from "./profiles";
import type { ProfileMap } from "./profiles";
import { strings } from "./strings";
import type { ChatStrings } from "./strings";
import { firstName, formatDuration, listTime } from "./timeline";
import "./chat.css";

type Outgoing = "waiting" | "failed";

/** What a conversation's last message looks like in one line. */
function preview(
  message: Message,
  t: ChatStrings,
): { icon: ReactNode; text: string } {
  const { body } = message;
  switch (body.kind) {
    case "text":
      return { icon: null, text: body.text.replace(/\s+/g, " ") };
    case "photo":
      return {
        icon: <Camera size={15} strokeWidth={2.2} aria-hidden="true" />,
        text: t.photo,
      };
    case "voice":
      return {
        icon: <Mic size={15} strokeWidth={2.2} aria-hidden="true" />,
        text: `${t.voice} · ${formatDuration(body.durationMs)}`,
      };
    case "pin":
      return {
        icon: <MapPin size={15} strokeWidth={2.2} aria-hidden="true" />,
        text: body.label || t.pin,
      };
  }
}

interface RowProps {
  conv: Conversation;
  me: UserId | null;
  profiles: ProfileMap;
  unread: number;
  outgoing: Outgoing | undefined;
  now: number;
  lang: string;
  t: ChatStrings;
}

function ConversationRow({
  conv,
  me,
  profiles,
  unread,
  outgoing,
  now,
  lang,
  t,
}: RowProps) {
  const info = convInfo(
    conv,
    me,
    profiles,
    conv.kind === "group" ? t.group : t.unknown,
  );
  const last = conv.lastMessage;
  const line = last ? preview(last, t) : null;
  let who = "";
  if (last && last.senderId === me) who = `${t.you}: `;
  else if (last && conv.kind === "group") {
    const sender = firstName(profiles[last.senderId]?.name ?? "");
    if (sender) who = `${sender}: `;
  }

  return (
    <button
      type="button"
      className={cx("chat-row", unread > 0 && "is-unread")}
      onClick={() => {
        haptic("light");
        useUi.getState().open({ kind: "conversation", convId: conv.id });
      }}
    >
      <ConvAvatar
        conv={conv}
        others={info.others}
        profiles={profiles}
        title={info.title}
        size={52}
      />
      <span className="chat-row__main">
        <span className="chat-row__top">
          <span
            className={cx(
              "chat-row__name truncate",
              unread > 0 ? "t-headline" : "t-body",
            )}
          >
            {info.title}
          </span>
          <span className="chat-row__time t-footnote t-num">
            {listTime(last?.sentAt ?? conv.createdAt, now, lang, t)}
          </span>
        </span>
        <span className="chat-row__bottom">
          <span className="chat-row__preview t-callout">
            {outgoing ? (
              <span
                className={cx(
                  "chat-row__mark",
                  outgoing === "failed" && "is-failed",
                )}
                role="img"
                aria-label={outgoing === "failed" ? t.notSent : t.waiting}
              >
                {outgoing === "failed" ? (
                  <CircleAlert size={15} strokeWidth={2.4} />
                ) : (
                  <Clock size={15} strokeWidth={2.4} />
                )}
              </span>
            ) : null}
            {line ? (
              <>
                {line.icon}
                <span className="truncate">
                  {who}
                  {line.text}
                </span>
              </>
            ) : (
              <span className="truncate">
                {conv.kind === "group"
                  ? t.members(conv.memberIds.length)
                  : t.noMessages}
              </span>
            )}
          </span>
          {unread > 0 ? (
            <span
              className="nb-badge chat-row__badge t-num"
              role="img"
              aria-label={t.unreadAria(unread)}
            >
              {unread > 99 ? "99+" : unread}
            </span>
          ) : null}
        </span>
      </span>
    </button>
  );
}

/** Re-renders once a minute so "21:04" turns into "Yesterday" without a reload. */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

export function ChatTab() {
  const t = useStrings(strings);
  const lang = useLang();
  const me = useSession((s) => s.me?.id ?? null);
  const conversations = useChat((s) => s.conversations);
  const messages = useChat((s) => s.messages);
  const unread = useChat((s) => s.unread);
  const loading = useChat((s) => s.loading);
  const error = useChat((s) => s.error);
  const link = useLink((s) => s.status);
  const now = useNow();

  const [query, setQuery] = useState("");
  const [composing, setComposing] = useState(false);
  const [retrying, setRetrying] = useState(false);

  const memberIds = useMemo(
    () => Array.from(new Set(conversations.flatMap((c) => c.memberIds))),
    [conversations],
  );
  const profiles = useProfiles(memberIds);

  /** Conversations with something of mine still in the outbox. */
  const outgoing = useMemo(() => {
    const map: Record<string, Outgoing> = {};
    for (const [convId, list] of Object.entries(messages)) {
      for (const m of list) {
        if (m.senderId !== me || m.status === "sent") continue;
        if (m.status === "failed") map[convId] = "failed";
        else map[convId] ??= "waiting";
      }
    }
    return map;
  }, [messages, me]);

  const q = query.trim().toLowerCase();
  const shown = useMemo(() => {
    if (!q) return conversations;
    return conversations.filter((conv) => {
      const info = convInfo(conv, me, profiles, "");
      if (info.title.toLowerCase().includes(q)) return true;
      if (
        info.others.some((id) => profiles[id]?.name.toLowerCase().includes(q))
      )
        return true;
      const last = conv.lastMessage?.body;
      return last?.kind === "text" && last.text.toLowerCase().includes(q);
    });
  }, [conversations, q, me, profiles]);

  const retry = (): void => {
    setRetrying(true);
    void useChat
      .getState()
      .load()
      .finally(() => setRetrying(false));
  };

  const newChatButton = (
    <IconButton
      label={t.newChat}
      variant="filled"
      onClick={() => setComposing(true)}
    >
      <SquarePen size={20} strokeWidth={2.2} />
    </IconButton>
  );

  // The screen body is unpadded so list rows can run edge to edge; everything
  // else sits in `.chat-tab__pad`.
  let content: ReactNode;
  if (conversations.length === 0) {
    if (loading || retrying) {
      content = <EmptyState busy title={t.loading} />;
    } else if (error) {
      const offline = link === "offline";
      content = (
        <EmptyState
          tone={offline ? "offline" : "error"}
          icon={offline ? <WifiOff /> : <CircleAlert />}
          title={offline ? t.offlineTitle : t.errorTitle}
          body={offline ? t.offlineBody : undefined}
          action={
            <Button variant="secondary" onClick={retry}>
              {t.retry}
            </Button>
          }
        />
      );
    } else {
      content = (
        <EmptyState
          icon={<MessageCircle />}
          title={t.emptyTitle}
          body={t.emptyBody}
          action={
            <Button onClick={() => setComposing(true)}>{t.startChat}</Button>
          }
        />
      );
    }
  } else {
    content = (
      <>
        <div className="chat-tab__pad">
          <TextField
            className="chat-tab__search"
            shape="pill"
            type="search"
            icon={<Search />}
            ariaLabel={t.search}
            placeholder={t.search}
            value={query}
            onChange={setQuery}
            enterKeyHint="search"
            clearable
          />
          {shown.length === 0 ? (
            <EmptyState
              compact
              icon={<Search />}
              title={t.noMatchTitle}
              body={t.noMatchBody(query.trim())}
            />
          ) : null}
        </div>
        {shown.length === 0 ? null : (
          <div className="chat-list" role="list">
            {shown.map((conv) => (
              <div className="chat-list__item" role="listitem" key={conv.id}>
                <ConversationRow
                  conv={conv}
                  me={me}
                  profiles={profiles}
                  unread={unread[conv.id] ?? 0}
                  outgoing={outgoing[conv.id]}
                  now={now}
                  lang={lang}
                  t={t}
                />
              </div>
            ))}
          </div>
        )}
      </>
    );
  }

  return (
    <Screen title={t.title} right={newChatButton} padded={false}>
      {conversations.length === 0 ? (
        <div className="chat-tab__pad">{content}</div>
      ) : (
        content
      )}
      <AnimatePresence>
        {composing ? (
          <NewChatSheet key="new" onClose={() => setComposing(false)} />
        ) : null}
      </AnimatePresence>
    </Screen>
  );
}
