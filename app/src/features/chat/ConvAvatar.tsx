import type { CSSProperties } from 'react';
import { Users } from 'lucide-react';
import type { Conversation, UserId } from '@shared/contracts';
import { Avatar } from '@/ui';
import type { ProfileMap } from './profiles';

export interface ConvAvatarProps {
  conv: Pick<Conversation, 'kind'>;
  /** Everyone in the conversation but me. */
  others: readonly UserId[];
  profiles: ProfileMap;
  title: string;
  size: number;
}

/** One face for a DM, two overlapping faces for a group. */
export function ConvAvatar({ conv, others, profiles, title, size }: ConvAvatarProps) {
  if (conv.kind === 'dm' || others.length === 1) {
    const profile = others[0] ? profiles[others[0]] : undefined;
    return <Avatar name={profile?.name ?? title} photo={profile?.photo} hue={profile?.hue} size={size} />;
  }
  const style = { '--ga': `${size}px` } as CSSProperties;
  if (others.length === 0) {
    return (
      <span className="chat-gavatar__solo" style={style} aria-hidden="true">
        <Users size={Math.round(size * 0.46)} strokeWidth={2.1} />
      </span>
    );
  }
  const small = Math.round(size * 0.66);
  return (
    <span className="chat-gavatar" style={style} aria-hidden="true">
      {others.slice(0, 2).map((id) => {
        const profile = profiles[id];
        return <Avatar key={id} name={profile?.name ?? id} photo={profile?.photo} hue={profile?.hue} size={small} />;
      })}
    </span>
  );
}
