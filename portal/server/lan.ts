/** Which address should phones use? The Wi-Fi or hotspot one, never a virtual adapter. */
import { networkInterfaces } from 'node:os';

const VIRTUAL =
  /vethernet|wsl|hyper-v|tailscale|loopback|npcap|virtualbox|vmware|docker|zerotier|bluetooth|wireguard|vpn|^tun|^tap|^utun|^br-/i;
const PRIVATE = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;

export interface Nic {
  name: string;
  address: string;
}

/** Best first. */
export function rankAddresses(nics: Nic[]): string[] {
  const score = ({ name, address }: Nic): number => {
    if (VIRTUAL.test(name) || address.startsWith('127.') || address.startsWith('169.254.')) return -1;
    let s = PRIVATE.test(address) ? 10 : 1;
    if (address.startsWith('192.168.137.')) s += 30; // this laptop is the hotspot (Windows)
    else if (address.startsWith('172.20.10.')) s += 20; // joined to an iPhone hotspot
    if (/wi-?fi|wlan|wireless/i.test(name)) s += 8;
    return s;
  };
  return nics
    .map((n) => ({ a: n.address, s: score(n) }))
    .filter((x) => x.s >= 0)
    .sort((a, b) => b.s - a.s)
    .map((x) => x.a);
}

export function lanAddresses(): string[] {
  const override = process.env.RELAY_HOST?.trim();
  const found = rankAddresses(
    Object.entries(networkInterfaces()).flatMap(([name, list]) =>
      (list ?? []).filter((i) => i.family === 'IPv4').map((i) => ({ name, address: i.address })),
    ),
  );
  return override ? [override, ...found.filter((a) => a !== override)] : found;
}
