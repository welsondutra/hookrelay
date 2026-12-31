import { isPrivateHost, isPrivateUrl } from './private-url.js';

describe('isPrivateHost', () => {
  it.each(['localhost', 'api.localhost', 'printer.local', 'db.internal', '127.0.0.1', '127.8.8.8', '10.0.0.5', '172.16.0.1', '172.31.255.1', '192.168.1.10', '169.254.169.254', '0.0.0.0', '100.64.0.1'])(
    'blocks %s',
    (host) => {
      expect(isPrivateHost(host)).toBe(true);
    },
  );

  it.each(['example.com', 'api.example.com', '8.8.8.8', '172.15.0.1', '172.32.0.1', '100.63.0.1', '192.169.0.1', '11.0.0.1'])(
    'allows %s',
    (host) => {
      expect(isPrivateHost(host)).toBe(false);
    },
  );

  it('handles IPv6 loopback, unique local and link local addresses', () => {
    expect(isPrivateHost('[::1]')).toBe(true);
    expect(isPrivateHost('fd12:3456::1')).toBe(true);
    expect(isPrivateHost('fe80::1')).toBe(true);
    expect(isPrivateHost('2606:4700::1111')).toBe(false);
  });

  it('sees through IPv4 mapped IPv6 addresses', () => {
    expect(isPrivateHost('::ffff:7f00:1')).toBe(true);
    expect(isPrivateHost('::ffff:808:808')).toBe(false);
  });

  it('is not fooled by a public name that merely contains a private one', () => {
    expect(isPrivateHost('localhost.example.com')).toBe(false);
    expect(isPrivateHost('notlocal.com')).toBe(false);
  });
});

describe('isPrivateUrl', () => {
  it('reads the host out of a URL', () => {
    expect(isPrivateUrl('http://127.0.0.1:8080/hook')).toBe(true);
    expect(isPrivateUrl('https://[::1]/hook')).toBe(true);
    expect(isPrivateUrl('http://[::ffff:127.0.0.1]/hook')).toBe(true);
    expect(isPrivateUrl('https://example.com/hook')).toBe(false);
  });

  it('does not decide on strings that are not URLs', () => {
    expect(isPrivateUrl('not a url')).toBe(false);
  });
});
