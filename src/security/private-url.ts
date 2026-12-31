import { isIPv4, isIPv6 } from 'node:net';

const PRIVATE_NAMES = ['localhost', '.localhost', '.local', '.internal', '.lan', '.home.arpa'];

function isPrivateIPv4(address: string): boolean {
  const [a, b] = address.split('.').map(Number);
  return (
    a === 0 || // "this" network
    a === 10 ||
    a === 127 || // loopback
    (a === 100 && b >= 64 && b <= 127) || // carrier grade NAT
    (a === 169 && b === 254) || // link local, includes cloud metadata services
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168)
  );
}

function isPrivateIPv6(address: string): boolean {
  const value = address.toLowerCase();
  if (value === '::' || value === '::1') return true;
  if (/^f[cd]/.test(value)) return true; // unique local fc00::/7
  if (/^fe[89ab]/.test(value)) return true; // link local fe80::/10
  // IPv4 mapped addresses are normalized to hex pairs: ::ffff:7f00:1 is 127.0.0.1.
  const mapped = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(value);
  if (mapped) {
    const high = parseInt(mapped[1], 16);
    const low = parseInt(mapped[2], 16);
    return isPrivateIPv4(`${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`);
  }
  return false;
}

/** True when a host name or address points at the machine itself or at a private network. */
export function isPrivateHost(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (isIPv4(host)) return isPrivateIPv4(host);
  if (isIPv6(host)) return isPrivateIPv6(host);
  return PRIVATE_NAMES.some((name) => (name.startsWith('.') ? host.endsWith(name) : host === name));
}

/**
 * True when a URL targets a private host. A string that is not a URL returns false,
 * format errors are reported by the URL validation, not here.
 */
export function isPrivateUrl(url: string): boolean {
  try {
    return isPrivateHost(new URL(url).hostname);
  } catch {
    return false;
  }
}
