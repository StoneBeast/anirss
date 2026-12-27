import type proxy = require('./proxy');

export interface AuthConfig {
  initialized: boolean;
  username: string;
  passwordHash: string;
  recoveryCodeHash: string;
  recoveryCodeMask: string;
  recoveryCodePrompt: boolean;
  sessionVersion: number;
  updatedAt: number;
  bypass: { enabled: boolean; allowlist: string[] };
  trustedProxies: string[];
}

export interface LibraryEntry {
  id: string;
  name: string;
  root?: string;
  layout: string;
  isDefault: boolean;
  createdAt?: number;
  // 旧路径在无法迁移时仍按原样保留。
  path?: string;
  template?: string;
  downloadDir?: string;
}

export interface Subscription extends Record<string, unknown> {
  id: string;
  name?: string;
  baseId?: string;
  path?: string;
  url?: string;
  seen: Record<string, number>;
  skippedItemKeys: string[];
  enabled: boolean;
  intervalMin: number;
  maxPerCheck: number;
  include: string;
  exclude: string;
  ignoreCase: boolean;
  savePath: string;
  libraryId: string;
  librarySeason: number;
  seriesName: string;
  category: string;
  tags: string;
  meta?: Partial<import('./meta').HomeMeta> & { error?: string };
  createdAt?: number;
  updatedAt?: number;
  needsSeed?: boolean;
  lastRunAt?: number;
  totalDownloads?: number;
  lastDownloadAt?: number;
  lastCheck?: {
    at: number;
    ok: boolean;
    error: string;
    newCount: number;
    downloaded: number;
    failed: number;
    feedTitle?: string;
    total?: number;
    duplicates?: number;
    seedOnly?: boolean;
    durationMs?: number;
  } | null;
}

export interface ExtraLink {
  dest: string;
  layout?: string;
  lastDest?: string;
  season: number;
  enabled: boolean;
  rename: boolean;
  offset: number;
  subOffset: number | null;
  done: boolean;
  at: number;
  files: number;
  videos: number;
  subs: number;
  linked: number;
  existed: number;
  conflicts: number;
  skipped: number;
  bytes: number;
  error: string;
  attempts: number;
  retryAt: number;
}

export interface Extra extends Record<string, unknown> {
  id: string;
  name: string;
  source: 'file' | 'magnet';
  magnet: string;
  hash: string;
  fileName: string;
  savePath: string;
  libraryId: string;
  seriesName: string;
  category: string;
  tags: string;
  paused: boolean;
  ok: boolean;
  error: string;
  createdAt: number;
  qb: { progress?: number; savePath?: string; [key: string]: unknown } | null;
  subs?: { name: string; label?: string; size: number; at: number }[];
  hardlink: ExtraLink;
}

// 仅描述内存态。磁盘凭据可能是密文，读取时先交由 SecretManager 处理。
export interface StoreData extends Record<string, unknown> {
  version: number;
  appVersion: string;
  createdAt: number;
  updatedAt: number;
  qb: {
    baseUrl: string;
    username: string;
    password: string;
    skipTlsVerify: boolean;
    verifiedAt: number;
    configured?: boolean;
    lastTest: ({ at: number; ok: boolean } & Record<string, unknown>) | null;
  };
  proxy: ReturnType<typeof proxy.defaultProxy>;
  auth: AuthConfig;
  hardlink: {
    mode: 'mirror' | 'season';
    videoExts: string;
    subExts: string;
    excludeDirs: string;
    excludeTags: string;
    includeFonts: boolean;
    stripRoot: boolean;
    renamePattern: string;
    defaultDest: string;
  };
  bases: { id: string; name: string; url: string; note: string; createdAt: number }[];
  paths: LibraryEntry[];
  subs: Subscription[];
  extras: Extra[];
  downloads: DownloadRecord[];
  logs: unknown[];
}

export interface DownloadRecord extends Record<string, unknown> {
  id: string;
  status: string;
  dedupe: boolean;
  subId?: string;
  itemKey?: string;
  title?: string;
  torrentUrl?: string;
  savePath?: string;
  category?: string;
  tags?: string;
  createdAt?: number;
  updatedAt?: number;
  mode?: string;
  error?: string;
}
