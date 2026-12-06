export type HeaderBag = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw?.split(',')[0]?.trim() || undefined;
}

/** IP do cliente atrás da Vercel: `x-real-ip`, depois o primeiro de `x-forwarded-for`, depois o socket. */
export function clientIp(headers: HeaderBag | undefined, socketAddress?: string): string {
  const ip = first(headers?.['x-real-ip']) ?? first(headers?.['x-forwarded-for']) ?? socketAddress;
  return ip && ip.length <= 64 ? ip : '0.0.0.0';
}

export function headerValue(headers: HeaderBag | undefined, name: string): string | undefined {
  const raw = headers?.[name.toLowerCase()] ?? headers?.[name];
  return Array.isArray(raw) ? raw[0] : raw;
}
