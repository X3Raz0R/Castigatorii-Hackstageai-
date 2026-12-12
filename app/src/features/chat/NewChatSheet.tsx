import { useMemo, useState } from 'react';
import { Check, ChevronLeft, Search, UserPlus, Users } from 'lucide-react';
import { NibiError } from '@shared/contracts';
import type { Profile, UserId } from '@shared/contracts';
import { useStrings } from '@/lib/i18n';
import { useChat } from '@/state/chat';
import { useFriends } from '@/state/friends';
import { useUi } from '@/state/ui';
import { Avatar, Button, Chip, EmptyState, ListRow, Section, Sheet, Spinner, TextField, cx, haptic } from '@/ui';
import { strings } from './strings';
import { firstName } from './timeline';

export interface NewChatSheetProps {
  onClose(): void;
}

const MAX_GROUP_NAME = 40;

function matches(profile: Profile, query: string): boolean {
  if (!query) return true;
  return profile.name.toLowerCase().includes(query) || profile.id.toLowerCase().includes(query);
}

/** Pick a friend to message, or name a group and choose its members. */
export function NewChatSheet({ onClose }: NewChatSheetProps) {
  const t = useStrings(strings);
  const allFriends = useFriends((s) => s.friends);
  const friends = useMemo(
    () =>
      allFriends
        .filter((f) => f.status === 'accepted')
        .map((f) => f.profile)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [allFriends],
  );

  const [step, setStep] = useState<'pick' | 'group'>('pick');
  const [query, setQuery] = useState('');
  const [name, setName] = useState('');
  const [picked, setPicked] = useState<UserId[]>([]);
  /** Friend id being opened, or 'group' while the group is created. */
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const q = query.trim().toLowerCase();
  const shown = useMemo(() => friends.filter((p) => matches(p, q)), [friends, q]);

  const fail = (err: unknown): void => {
    const message = err instanceof NibiError && err.code === 'offline' ? t.needSignal : t.failed;
    setError(message);
    haptic('error');
  };

  const openConversation = (convId: string): void => {
    onClose();
    useUi.getState().open({ kind: 'conversation', convId });
  };

  const openDm = async (id: UserId): Promise<void> => {
    if (busy) return;
    setBusy(id);
    setError(null);
    try {
      const conv = await useChat.getState().openDm(id);
      openConversation(conv.id);
    } catch (err) {
      fail(err);
    } finally {
      setBusy(null);
    }
  };

  const createGroup = async (): Promise<void> => {
    const groupName = name.trim();
    if (busy || !groupName || picked.length === 0) return;
    setBusy('group');
    setError(null);
    try {
      const conv = await useChat.getState().createGroup(groupName, picked);
      openConversation(conv.id);
    } catch (err) {
      fail(err);
    } finally {
      setBusy(null);
    }
  };

  const toggle = (id: UserId): void => {
    haptic('selection');
    setPicked((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));
  };

  const addFriend = (): void => {
    onClose();
    useUi.getState().open({ kind: 'addFriend' });
  };

  const friendList =
    friends.length === 0 ? (
      <EmptyState
        compact
        icon={<UserPlus />}
        title={t.noFriendsTitle}
        body={t.noFriendsBody}
        action={
          <Button variant="secondary" onClick={addFriend}>
            {t.addFriend}
          </Button>
        }
      />
    ) : shown.length === 0 ? (
      <EmptyState compact icon={<Search />} title={t.noFriendMatch} />
    ) : null;

  const errorNote = error ? (
    <p className="t-footnote" role="alert" style={{ color: 'var(--live)' }}>
      {error}
    </p>
  ) : null;

  if (step === 'group') {
    const ready = name.trim().length > 0 && picked.length > 0;
    return (
      <Sheet
        detents={['92%']}
        onClose={onClose}
        title={t.newGroup}
        footer={
          <Button block size="lg" disabled={!ready} busy={busy === 'group'} onClick={() => void createGroup()}>
            {picked.length > 0 ? t.createCount(picked.length) : t.create}
          </Button>
        }
      >
        <div className="chat-new">
          <Button
            variant="ghost"
            size="sm"
            icon={<ChevronLeft size={18} strokeWidth={2.4} />}
            style={{ alignSelf: 'flex-start', marginLeft: -8 }}
            onClick={() => {
              setStep('pick');
              setError(null);
            }}
          >
            {t.back}
          </Button>
          <TextField
            label={t.groupName}
            placeholder={t.groupNamePlaceholder}
            value={name}
            onChange={setName}
            maxLength={MAX_GROUP_NAME}
            autoCapitalize="sentences"
            enterKeyHint="done"
            clearable
          />
          {picked.length > 0 ? (
            <div className="chat-new__picked">
              {picked.map((id) => {
                const profile = friends.find((p) => p.id === id);
                return (
                  <Chip key={id} tone="accent" selected onPress={() => toggle(id)}>
                    {firstName(profile?.name ?? id) || id}
                  </Chip>
                );
              })}
            </div>
          ) : null}
          {errorNote}
          {friends.length > 0 ? (
            <TextField
              shape="pill"
              type="search"
              icon={<Search />}
              ariaLabel={t.searchFriends}
              placeholder={t.searchFriends}
              value={query}
              onChange={setQuery}
              clearable
            />
          ) : null}
          {friendList ?? (
            <Section title={t.pickMembers}>
              {shown.map((p) => {
                const on = picked.includes(p.id);
                return (
                  <ListRow
                    key={p.id}
                    leading={<Avatar name={p.name} photo={p.photo} hue={p.hue} size={40} />}
                    title={p.name}
                    subtitle={p.id}
                    chevron={false}
                    onPress={() => toggle(p.id)}
                    value={
                      <span className={cx('chat-new__check', on && 'is-on')} role="img" aria-label={on ? t.selected : undefined}>
                        <Check size={14} strokeWidth={3.2} />
                      </span>
                    }
                  />
                );
              })}
            </Section>
          )}
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet detents={['92%']} onClose={onClose} title={t.newChatTitle}>
      <div className="chat-new">
        {friends.length > 0 ? (
          <TextField
            shape="pill"
            type="search"
            icon={<Search />}
            ariaLabel={t.searchFriends}
            placeholder={t.searchFriends}
            value={query}
            onChange={setQuery}
            clearable
          />
        ) : null}
        {friends.length > 0 && !q ? (
          <Section>
            <ListRow
              leading={
                <span className="chat-new__tile">
                  <Users />
                </span>
              }
              title={t.newGroup}
              subtitle={t.newGroupHint}
              onPress={() => {
                setStep('group');
                setQuery('');
                setError(null);
              }}
            />
          </Section>
        ) : null}
        {errorNote}
        {friendList ?? (
          <Section title={t.friends}>
            {shown.map((p) => (
              <ListRow
                key={p.id}
                leading={<Avatar name={p.name} photo={p.photo} hue={p.hue} size={40} />}
                title={p.name}
                subtitle={p.id}
                chevron={false}
                disabled={busy !== null && busy !== p.id}
                onPress={() => void openDm(p.id)}
                value={busy === p.id ? <Spinner size={18} /> : undefined}
              />
            ))}
          </Section>
        )}
      </div>
    </Sheet>
  );
}
