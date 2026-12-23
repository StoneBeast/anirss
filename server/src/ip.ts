import net = require('net');

// util 仍由 CommonJS 提供，仅声明本模块使用的接口。
const { badRequest }: { badRequest(message: string, code: string): Error } = require('./util');

export interface CidrEntry {
  raw: string;
  ver: 4 | 6;
  prefix: number;
  network: bigint;
  mask: bigint;
}

interface ListOptions {
  strict?: boolean;
  label?: string;
  max?: number;
}

export function normalizeIp(raw: unknown): string {
  let s = String(raw || '').trim();
  if (!s) return '';
  if (s.startsWith('[') && s.endsWith(']')) s = s.slice(1, -1);
  // 去掉 IPv6 scope id（如 fe80::1%eth0）
  const pct = s.indexOf('%');
  if (pct >= 0) s = s.slice(0, pct);
  // IPv4-mapped IPv6（::ffff:192.168.1.1 或 ::ffff:c0a8:0101）
  const mappedV4 = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(s);
  if (mappedV4 && net.isIP(mappedV4[1]) === 4) return mappedV4[1];
  const mappedHex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(s);
  if (mappedHex) {
    const hi = parseInt(mappedHex[1], 16);
    const lo = parseInt(mappedHex[2], 16);
    return `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
  }
  return s.toLowerCase();
}

function ipv4ToBigInt(ip: string): bigint | null {
  const parts = ip.split('.').map((n) => Number(n));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return (BigInt(parts[0]) << 24n) | (BigInt(parts[1]) << 16n) | (BigInt(parts[2]) << 8n) | BigInt(parts[3]);
}

function ipv6ToBigInt(ip: string): bigint | null {
  const lower = ip.toLowerCase();
  if (lower.includes('.')) {
    const lastColon = lower.lastIndexOf(':');
    const v4 = ipv4ToBigInt(lower.slice(lastColon + 1));
    if (v4 === null) return null;
    const hi = Number((v4 >> 16n) & 0xffffn).toString(16);
    const lo = Number(v4 & 0xffffn).toString(16);
    return ipv6ToBigInt(`${lower.slice(0, lastColon)}:${hi}:${lo}`);
  }
  const halves = lower.split('::');
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  if (halves.length === 1 && left.length !== 8) return null;
  const missing = 8 - (left.length + right.length);
  if (missing < 0) return null;
  const groups = halves.length === 2
    ? [...left, ...Array<string>(missing).fill('0'), ...right]
    : left;
  if (groups.length !== 8) return null;
  let value = 0n;
  for (const g of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
    value = (value << 16n) | BigInt(parseInt(g, 16));
  }
  return value;
}

export function parseCidrEntry(raw: unknown): CidrEntry | null {
  const text = String(raw || '').trim();
  if (!text) return null;
  const slash = text.indexOf('/');
  const ipRaw = slash >= 0 ? text.slice(0, slash).trim() : text;
  const prefixRaw = slash >= 0 ? text.slice(slash + 1).trim() : '';
  const ip = normalizeIp(ipRaw);
  const ver = net.isIP(ip);
  if (ver !== 4 && ver !== 6) return null;
  const bits = ver === 4 ? 32 : 128;
  let prefix = bits;
  if (slash >= 0) {
    if (!/^\d{1,3}$/.test(prefixRaw)) return null;
    prefix = Number(prefixRaw);
    if (!Number.isInteger(prefix) || prefix < 0 || prefix > bits) return null;
  }
  const val = ver === 4 ? ipv4ToBigInt(ip) : ipv6ToBigInt(ip);
  if (val === null) return null;
  const shift = BigInt(bits - prefix);
  const mask = prefix === 0 ? 0n : (((1n << BigInt(bits)) - 1n) >> shift) << shift;
  return {
    raw: slash >= 0 ? `${ip}/${prefix}` : ip,
    ver,
    prefix,
    network: val & mask,
    mask,
  };
}

function splitIpEntries(input: unknown): string[] {
  if (Array.isArray(input)) {
    return input.map((s) => String(s == null ? '' : s).trim()).filter(Boolean);
  }
  return String(input == null ? '' : input)
    .split(/[\r\n,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function parseIpList(input: unknown, { strict = false, label = 'IP/CIDR 列表', max = 100 }: ListOptions = {}): CidrEntry[] {
  const rawItems = splitIpEntries(input);
  if (strict && rawItems.length > max) {
    throw badRequest(`${label}最多支持 ${max} 条`, 'IP_LIST_TOO_LONG');
  }
  const parsed: CidrEntry[] = [];
  const seen = new Set<string>();
  for (const item of rawItems.slice(0, max)) {
    const entry = parseCidrEntry(item);
    if (!entry) {
      if (strict) throw badRequest(`${label}包含无效项：${item}`, 'BAD_IP_CIDR');
      continue;
    }
    if (seen.has(entry.raw)) continue;
    seen.add(entry.raw);
    parsed.push(entry);
  }
  return parsed;
}

export function ipMatchesParsed(rawIp: unknown, parsedList: readonly CidrEntry[] | null | undefined): boolean {
  if (!parsedList || !parsedList.length) return false;
  const ip = normalizeIp(rawIp);
  const ver = net.isIP(ip);
  if (ver !== 4 && ver !== 6) return false;
  const val = ver === 4 ? ipv4ToBigInt(ip) : ipv6ToBigInt(ip);
  if (val === null) return false;
  for (const entry of parsedList) {
    if (entry.ver !== ver) continue;
    if ((val & entry.mask) === entry.network) return true;
  }
  return false;
}
