'use strict';

const { proxyFor } = require('./proxy');
const { fetchBuffer } = require('./http');
const { APP_VERSION, httpError } = require('./util');

const RELEASES_API = 'https://api.github.com/repos/StoneBeast/anirss/releases/latest';
const RELEASES_PAGE = 'https://github.com/StoneBeast/anirss/releases';
const CACHE_MS = 5 * 60 * 1000;
const STABLE_TAG = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

function parseVersion(tag) {
  const parts = typeof tag === 'string' && STABLE_TAG.exec(tag)?.slice(1).map(Number);
  return parts && parts.every(Number.isSafeInteger) ? parts : null;
}

function isNewerVersion(latest, current) {
  for (let i = 0; i < current.length; i++) {
    if (latest[i] !== current[i]) return latest[i] > current[i];
  }
  return false;
}

function createUpdateChecker({ fetchRelease = fetchBuffer } = {}) {
  let cached;
  let pending;

  async function loadRelease() {
    try {
      const { buffer } = await fetchRelease(RELEASES_API, {
        proxy: proxyFor('updates'),
        accept: 'application/vnd.github+json',
        userAgent: `AniRSS/${APP_VERSION}`,
        deadline: 8000,
        maxBytes: 1024 * 1024,
        maxRedirects: 0,
        allowLocal: false,
      });
      const release = JSON.parse(buffer.toString('utf8'));
      const tag = release?.tag_name;
      const latest = parseVersion(tag);
      if (!latest || release.draft !== false || release.prerelease !== false) {
        throw new Error('GitHub response did not contain a stable release');
      }
      const result = {
        latestVersion: tag.slice(1),
        updateAvailable: isNewerVersion(latest, parseVersion(`v${APP_VERSION}`)),
        releaseUrl: `${RELEASES_PAGE}/tag/${tag}`,
      };
      cached = { result, expiresAt: Date.now() + CACHE_MS };
      return result;
    } catch (cause) {
      const error = httpError(502, '无法从 GitHub 检查更新，请确认 AniRSS 能访问 GitHub 后重试。', 'UPDATE_CHECK_FAILED');
      error.cause = cause;
      throw error;
    }
  }

  return async function checkForUpdates() {
    if (cached && cached.expiresAt > Date.now()) return cached.result;
    if (!pending) {
      pending = loadRelease().finally(() => { pending = null; });
    }
    return pending;
  };
}

module.exports = { createUpdateChecker };
