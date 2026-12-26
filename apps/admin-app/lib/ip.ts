/** IPv4 address or CIDR, or an exact IPv6 address, per comma-separated entry. */
function v4(text: string): number | null {
  const parts = text.split('.');
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part) || Number(part) > 255) return null;
    value = value * 256 + Number(part);
  }
  return value;
}

/** An empty list allows everyone. A list with only unreadable entries allows no one. */
export function ipAllowed(list: string | undefined, ip: string): boolean {
  const entries = (list ?? '')
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
  if (!entries.length) return true;
  const plain = ip.trim().toLowerCase().replace(/^::ffff:(?=\d+\.)/, '');
  const address = v4(plain);
  return entries.some((entry) => {
    const [base = '', bits] = entry.split('/');
    const network = v4(base);
    if (network === null || address === null) return bits === undefined && entry === plain;
    if (bits === undefined) return network === address;
    if (!/^\d{1,2}$/.test(bits) || Number(bits) > 32) return false;
    const size = 2 ** (32 - Number(bits));
    return Math.floor(network / size) === Math.floor(address / size);
  });
}

/** Vercel overwrites these headers, so a visitor cannot choose their own address there. */
export function clientIp(headers: { get(name: string): string | null }): string {
  return (
    headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim() ||
    headers.get('x-real-ip')?.trim() ||
    headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    '127.0.0.1'
  )
    .replace(/^::ffff:(?=\d+\.)/i, '') // an IPv4 address written the IPv6 way
    .slice(0, 64);
}
