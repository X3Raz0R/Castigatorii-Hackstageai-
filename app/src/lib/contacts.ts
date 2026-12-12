/**
 * Opt-in contact matching. Phone numbers are read on the device, normalised to
 * E.164 and hashed here; only the SHA-256 hashes go to `backend.matchContacts`.
 * Names and raw numbers never leave the phone.
 *
 * Three sources, best first:
 *  - `native`: @capacitor-community/contacts inside the Android app;
 *  - `picker`: the browser Contact Picker API (Chrome on Android, https only);
 *  - `none`:   neither — the UI offers a single phone-number field instead.
 */
import type { Profile, UserId } from '@shared/contracts';
import { backend } from '@/lib/backend';
import { hashPhone } from '@/lib/hash';
import { isNative } from '@/lib/platform';

export type ContactsSource = 'native' | 'picker' | 'none';

export interface ContactEntry {
  name: string;
  /** As stored in the address book; not normalised. */
  phones: string[];
}

export interface ContactMatch {
  profile: Profile;
  /** What this person is called in the user's own address book ('' for a typed number). */
  contactName: string;
}

export type ContactsErrorCode = 'denied' | 'unavailable' | 'cancelled';

export class ContactsError extends Error {
  code: ContactsErrorCode;
  constructor(code: ContactsErrorCode, message?: string) {
    super(message ?? code);
    this.name = 'ContactsError';
    this.code = code;
  }
}

// The Contact Picker API is not in lib.dom.
interface PickedContact {
  name?: string[];
  tel?: string[];
}
interface ContactsManager {
  select(properties: string[], options?: { multiple?: boolean }): Promise<PickedContact[]>;
}

function pickerApi(): ContactsManager | null {
  if (typeof navigator === 'undefined') return null;
  const manager = (navigator as Navigator & { contacts?: ContactsManager }).contacts;
  return manager && typeof manager.select === 'function' ? manager : null;
}

export function contactsSource(): ContactsSource {
  if (isNative) return 'native';
  return pickerApi() ? 'picker' : 'none';
}

async function readNative(): Promise<ContactEntry[]> {
  // Loaded on demand: the web bundle never needs the plugin.
  const { Contacts } = await import('@capacitor-community/contacts');
  let granted: string;
  try {
    granted = (await Contacts.checkPermissions()).contacts;
    if (granted !== 'granted' && granted !== 'limited') granted = (await Contacts.requestPermissions()).contacts;
  } catch (err) {
    // Plugin missing from the native build, or READ_CONTACTS not declared in the manifest.
    throw new ContactsError('unavailable', err instanceof Error ? err.message : undefined);
  }
  if (granted !== 'granted' && granted !== 'limited') throw new ContactsError('denied');
  try {
    const { contacts } = await Contacts.getContacts({ projection: { name: true, phones: true } });
    return contacts.map((c) => ({
      name: c.name?.display ?? [c.name?.given, c.name?.family].filter(Boolean).join(' '),
      phones: (c.phones ?? []).map((p) => p.number ?? '').filter((n) => n !== ''),
    }));
  } catch (err) {
    throw new ContactsError('unavailable', err instanceof Error ? err.message : undefined);
  }
}

async function readPicker(api: ContactsManager): Promise<ContactEntry[]> {
  let picked: PickedContact[];
  try {
    picked = await api.select(['name', 'tel'], { multiple: true });
  } catch (err) {
    // Needs a user gesture and a secure top-level page; anything else is "not here".
    throw new ContactsError('unavailable', err instanceof Error ? err.message : undefined);
  }
  if (picked.length === 0) throw new ContactsError('cancelled');
  return picked.map((c) => ({ name: c.name?.[0] ?? '', phones: c.tel ?? [] }));
}

/**
 * Reads the address book (native) or lets the user pick contacts (browser).
 * Must be called from a tap. Throws `ContactsError`.
 */
export async function readContacts(): Promise<ContactEntry[]> {
  if (isNative) return readNative();
  const api = pickerApi();
  if (!api) throw new ContactsError('unavailable');
  return readPicker(api);
}

/** hash → contact name, for every number that normalises to a real phone number. */
export async function hashContacts(entries: ContactEntry[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (const entry of entries) {
    for (const phone of entry.phones) {
      const hash = await hashPhone(phone);
      if (hash && !out.has(hash)) out.set(hash, entry.name);
    }
  }
  return out;
}

const BATCH = 400;

/**
 * Asks the backend which of these contacts are on Nibi. Sends hashes only.
 * `exclude` removes the user themself (their own number is usually in their contacts).
 */
export async function matchContacts(entries: ContactEntry[], exclude?: UserId): Promise<ContactMatch[]> {
  const byHash = await hashContacts(entries);
  const hashes = [...byHash.keys()];
  const seen = new Set<UserId>();
  const matches: ContactMatch[] = [];
  for (let i = 0; i < hashes.length; i += BATCH) {
    const profiles = await backend.matchContacts(hashes.slice(i, i + BATCH));
    for (const profile of profiles) {
      if (profile.id === exclude || seen.has(profile.id)) continue;
      seen.add(profile.id);
      matches.push({ profile, contactName: profile.phoneHash ? (byHash.get(profile.phoneHash) ?? '') : '' });
    }
  }
  matches.sort((a, b) => a.profile.name.localeCompare(b.profile.name));
  return matches;
}

/** Matches one typed phone number; null when it is not a phone number. */
export async function matchPhone(raw: string, exclude?: UserId): Promise<ContactMatch[] | null> {
  const hash = await hashPhone(raw);
  if (!hash) return null;
  const profiles = await backend.matchContacts([hash]);
  return profiles.filter((p) => p.id !== exclude).map((profile) => ({ profile, contactName: '' }));
}
