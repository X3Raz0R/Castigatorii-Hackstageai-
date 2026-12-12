/**
 * Tickets and profiles.
 *
 * DEMO SHORTCUT: any well-formed ticket code is valid (first scan creates the
 * row), and whoever knows a claimed ticket's code can restore that profile.
 */
import { NibiError } from '@shared/contracts';
import type { NewProfile, Profile, Ticket, UserId } from '@shared/contracts';
import { normaliseUserId } from '@/lib/ids';
import { newTicketRow, normaliseTicketCode, profileFromRow, ticketFromRow } from './rows';
import type { ProfileRow, TicketRow } from './rows';
import { isDuplicate, maybe, must, toNibiError } from './supabase';
import type { CloudCtx } from './supabase';

export interface Identity {
  redeemTicket(code: string): Promise<Ticket>;
  createProfile(input: NewProfile): Promise<Profile>;
  updateProfile(patch: Partial<Pick<Profile, 'name' | 'photo' | 'phoneHash'>>): Promise<Profile>;
  getProfile(id: UserId): Promise<Profile | null>;
  matchContacts(phoneHashes: string[]): Promise<Profile[]>;
  /** My display name for LiveKit; undefined when it cannot be fetched quickly. */
  myName(): Promise<string | undefined>;
  /** Called when the signed-in user changes. */
  reset(): void;
}

const NAME_LOOKUP_MS = 2_500;
const MAX_CONTACT_HASHES = 2_000;

export function createIdentity(
  ctx: CloudCtx,
  hooks: { onProfileCreated(profile: Profile): void; onProfileChanged(): void },
): Identity {
  let mine: Profile | null = null;

  async function fetchTicket(code: string): Promise<TicketRow | null> {
    return maybe<TicketRow>(ctx.sb.from('tickets').select('*').eq('code', code).maybeSingle());
  }

  async function getProfile(idRaw: UserId): Promise<Profile | null> {
    const id = normaliseUserId(idRaw) ?? idRaw;
    const row = await maybe<ProfileRow>(
      ctx.sb.from('profiles').select('*').eq('id', id).maybeSingle(),
    );
    if (!row) return null;
    const profile = profileFromRow(row);
    if (profile.id === ctx.me()) mine = profile;
    return profile;
  }

  return {
    async redeemTicket(input) {
      const code = normaliseTicketCode(input);
      if (!code) throw new NibiError('ticket_invalid');
      ctx.requireOnline();

      const existing = await fetchTicket(code);
      if (existing) return ticketFromRow(existing);

      // First time this code is seen: it becomes a ticket.
      const { data, error } = await ctx.sb
        .from('tickets')
        .insert(newTicketRow(code))
        .select('*')
        .single();
      if (!error && data) return ticketFromRow(data as TicketRow);
      if (isDuplicate(error)) {
        // Another phone scanned the same code a moment ago.
        const raced = await fetchTicket(code);
        if (raced) return ticketFromRow(raced);
      }
      throw toNibiError(error);
    },

    async createProfile(input) {
      ctx.requireOnline();
      const code = normaliseTicketCode(input.ticketCode);
      if (!code) throw new NibiError('ticket_invalid');
      const name = input.name.trim();
      if (!name) throw new NibiError('unknown', 'A name is required');

      // One transaction on the server: lock the ticket, draw a free id, claim.
      const data = await must<ProfileRow | ProfileRow[]>(
        ctx.sb.rpc('nibi_create_profile', {
          p_name: name,
          p_photo: input.photo,
          p_ticket_code: code,
          p_phone_hash: input.phoneHash ?? null,
        }),
      );
      const row = Array.isArray(data) ? data[0] : data;
      if (!row?.id) throw new NibiError('unknown', 'The server did not return a profile');
      mine = profileFromRow(row);
      hooks.onProfileCreated(mine);
      return mine;
    },

    async updateProfile(patch) {
      ctx.requireOnline();
      const me = ctx.requireMe();
      const changes: Record<string, string | null> = { updated_at: new Date().toISOString() };
      if (patch.name !== undefined) {
        const name = patch.name.trim();
        if (!name) throw new NibiError('unknown', 'A name is required');
        changes.name = name;
      }
      if (patch.photo !== undefined) changes.photo = patch.photo;
      if (patch.phoneHash !== undefined) changes.phone_hash = patch.phoneHash || null;

      const row = await maybe<ProfileRow>(
        ctx.sb.from('profiles').update(changes).eq('id', me).select('*').maybeSingle(),
      );
      if (!row) throw new NibiError('user_not_found');
      mine = profileFromRow(row);
      hooks.onProfileChanged();
      return mine;
    },

    getProfile,

    async matchContacts(phoneHashes) {
      ctx.requireOnline();
      const hashes = [...new Set(phoneHashes)].slice(0, MAX_CONTACT_HASHES);
      if (hashes.length === 0) return [];
      const rows = await must<ProfileRow[]>(
        ctx.sb.rpc('nibi_match_contacts', { p_hashes: hashes }),
      );
      const me = ctx.me();
      return rows.filter((row) => row.id !== me).map(profileFromRow);
    },

    async myName() {
      const me = ctx.me();
      if (!me) return undefined;
      if (mine?.id === me) return mine.name;
      // A call must not wait on a slow profile lookup: the name is cosmetic.
      const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), NAME_LOOKUP_MS));
      const profile = await Promise.race([getProfile(me).catch(() => null), timeout]);
      return profile?.name;
    },

    reset() {
      mine = null;
    },
  };
}
