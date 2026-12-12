/**
 * LiveKit participant identities carry a role prefix (see `identities` in
 * shared/contracts.ts): `user:NIBI-7K3F`, `stagecam:<stage>:<pov>`, `portal:<gate>`.
 */

export type ParsedIdentity =
  | { role: 'user'; userId: string }
  | { role: 'stagecam'; stageId: string; povId: string }
  | { role: 'portal'; gateId: string }
  | { role: 'unknown'; raw: string };

export function parseIdentity(identity: string): ParsedIdentity {
  const sep = identity.indexOf(':');
  if (sep <= 0) return { role: 'unknown', raw: identity };
  const prefix = identity.slice(0, sep);
  const rest = identity.slice(sep + 1);
  if (!rest) return { role: 'unknown', raw: identity };

  if (prefix === 'user') return { role: 'user', userId: rest };
  if (prefix === 'portal') return { role: 'portal', gateId: rest };
  if (prefix === 'stagecam') {
    // Stage ids may not contain ':' but be lenient with pov ids.
    const cut = rest.indexOf(':');
    if (cut <= 0 || cut === rest.length - 1) return { role: 'unknown', raw: identity };
    return { role: 'stagecam', stageId: rest.slice(0, cut), povId: rest.slice(cut + 1) };
  }
  return { role: 'unknown', raw: identity };
}

/** The Nibi user id behind an identity, or null for cameras and kiosks. */
export function userIdOf(identity: string): string | null {
  const parsed = parseIdentity(identity);
  return parsed.role === 'user' ? parsed.userId : null;
}

export interface PublisherCandidate {
  identity: string;
  hasVideo: boolean;
}

/**
 * Picks whose video a one-publisher view should show.
 *  - With a prefix (`'portal:'`, `'stagecam:'`) only matching identities count,
 *    so a caller publishing into the portal room is never shown as the portal.
 *  - Without one: a dedicated camera/kiosk with video wins, then anyone with
 *    video (a phone acting as stage cam joins as `user:`), then nobody.
 */
export function pickPublisher<T extends PublisherCandidate>(
  candidates: readonly T[],
  prefix?: string,
): T | undefined {
  if (prefix) {
    const matching = candidates.filter((c) => c.identity.startsWith(prefix));
    return matching.find((c) => c.hasVideo) ?? matching[0];
  }
  const withVideo = candidates.filter((c) => c.hasVideo);
  return withVideo.find((c) => parseIdentity(c.identity).role !== 'user') ?? withVideo[0];
}
