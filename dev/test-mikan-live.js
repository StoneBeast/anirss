'use strict';

// Explicit live metadata acceptance only. Run in a trusted, unpacked Next FPK on POSIX.
// This is not run by CI: real site outages, slow responses and incomplete pages are observations.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { withService } = require('./test-fnos-isolated');
const base = 'https://mikanime.tv';

function cleanText(value) {
  return value.replace(/<[^>]+>/g, '').replace(/&(?:amp|lt|gt|quot|apos|nbsp);/g, (match) =>
    ({ '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'", '&nbsp;': ' ' })[match]).replace(/&#(x[0-9a-f]+|[0-9]+);/gi, (_match, number) => {
    const code = number[0].toLowerCase() === 'x' ? parseInt(number.slice(1), 16) : Number(number);
    return Number.isSafeInteger(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
  }).replace(/\s+/g, ' ').trim();
}

function extractGroups(html) {
  // Independently find labeled group blocks and their publisher links, without parsing
  // torrent/magnet links or fetching any content pointed to by the page.
  const marks = [...html.matchAll(/<[a-z][^>]*\bclass=["'][^"']*\bsubgroup-text\b[^"']*["'][^>]*>/gi)];
  const groups = [];
  for (let i = 0; i < marks.length; i++) {
    const id = /\bid=["'](\d+)["']/i.exec(marks[i][0])?.[1];
    if (!id || groups.some((group) => group.id === id)) continue;
    const block = html.slice(marks[i].index, marks[i + 1]?.index ?? html.length);
    const publisher = /<a\b[^>]*href=["'][^"']*\/Home\/PublishGroup\/\d+[^"']*["'][^>]*>([\s\S]*?)<\/a>/i.exec(block)?.[1];
    const directHeading = /^([^<]*)/.exec(block.slice(marks[i][0].length))?.[1] || '';
    const rssLabel = /<a\b[^>]*href=["'][^"']*\/RSS\/Bangumi[^"']*["'][^>]*>([\s\S]*?)<\/a>/i.exec(block)?.[1];
    groups.push({ id, name: cleanText(publisher ?? rssLabel ?? '') || cleanText(directHeading) });
  }
  return groups;
}

async function directGroups(id) {
  assert.match(id, /^\d+$/);
  const url = `${base}/Home/Bangumi/${id}`;
  try {
    const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(20000), headers: { 'User-Agent': 'AniRSS isolated metadata acceptance', Accept: 'text/html' } });
    if (!response.ok) { await response.body?.cancel(); return { url, status: response.status, groups: [] }; }
    const chunks = [];
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > 4 * 1024 * 1024) throw new Error('HTML exceeds 4 MiB');
      chunks.push(Buffer.from(chunk));
    }
    const html = Buffer.concat(chunks).toString('utf8');
    const groups = extractGroups(html);
    return { url, status: response.status, groups };
  } catch (error) {
    return { url, error: error.name, groups: [] };
  }
}

const sortedIds = (groups) => groups.map((group) => String(group.id)).sort();
function summary(phase, response, elapsedMs) {
  const result = response.output;
  return { phase, status: response.status, elapsedMs, ...(response.status !== 200
    ? { errorCode: result.code }
    : { pending: result.pending, partial: result.partial, enriched: result.enriched, homePending: result.homePending,
      results: result.results.map((item) => ({ id: String(item.bangumiId), title: item.title,
        groups: item.subgroups.map((group) => ({ id: String(group.id), name: group.name,
          episodeCount: group.episodeCount, rssPresent: !!group.rssUrl, rssItems: group.rssItems, exact: group.exact })) })) }) };
}

async function searchCase(session, q) {
  const fetchPhase = async (phase) => {
    const start = performance.now();
    const response = await session.request(`/api/search?q=${encodeURIComponent(q)}&baseId=b_mikan&limit=12&phase=${phase}`,
      { expected: [200, 404, 502, 503, 504], timeout: 120000 });
    const view = summary(phase, response, Math.round(performance.now() - start));
    console.log(JSON.stringify({ query: q, ...view }));
    return view;
  };
  const attempts = [];
  for (let i = 0; i < 2; i++) {
    const core = await fetchPhase('core');
    const full = await fetchPhase('full');
    attempts.push({ core, full });
    if (full.status === 200 && !full.partial && !full.pending && full.results.length) break;
    if (i === 0) await delay(2000);
  }
  const final = attempts.at(-1).full;
  const comparisons = await compareTargets(q, final, directGroups);
  return { query: q, comparisons, complete: comparisons.every((comparison) => comparison.complete),
    finalPartial: final.partial, finalPending: final.pending, finalEnriched: final.enriched, attempts: attempts.length };
}

// Always compare the fixed reference pages, even when search omits one of them.
const targets = new Map([['久留美', ['4059']], ['Odd Taxi', ['2789', '2431']]]);
async function compareTargets(q, final, getGroups) {
  const comparisons = [];
  for (const id of targets.get(q)) {
    assert.match(id, /^\d+$/);
    const page = await getGroups(id);
    const found = final.status === 200 && final.results.find((item) => item.id === id);
    const matches = found && page.status === 200 && page.groups.length > 0
      && JSON.stringify(sortedIds(found.groups)) === JSON.stringify(sortedIds(page.groups));
    const namesMatch = matches && page.groups.every((group) => found.groups.some((item) =>
      item.id === group.id && item.name === (group.name || `字幕组 ${group.id}`)));
    const complete = !!(namesMatch && !final.partial && !final.pending && !final.homePending && final.enriched && found.groups.every((group) => group.rssPresent));
    comparisons.push({ id, page, apiGroups: found?.groups || [], matches: !!matches, namesMatch: !!namesMatch, complete });
  }
  return comparisons;
}

async function main() {
  assert(process.platform !== 'win32');
  assert.equal(require(path.resolve('server/util.js')).APP_NAME, 'anirss-next');
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'anirss-live-meta-'));
  try {
    const data = path.join(root, 'data');
    await fs.mkdir(data, { mode: 0o700 });
    await fs.writeFile(path.join(data, 'config.json'), JSON.stringify({ qb: { baseUrl: '', username: '', password: '' }, subs: [], extras: [] }), { mode: 0o600 });
    await withService(root, async ({ session }) => {
      await session.api('/api/auth/status');
      await session.api('/api/auth/setup', { method: 'POST', expected: 201, body: { username: 'live-metadata-test', password: `${randomUUID()}-Aa1!` } });
      for (const q of targets.keys()) {
        const result = await searchCase(session, q);
        console.log(JSON.stringify({ liveMetadata: result }));
      }
      assert.deepEqual((await session.api('/api/subs')).subs, []);
      assert.deepEqual((await session.api('/api/extras')).extras, []);
    });
  } finally { await fs.rm(root, { recursive: true, force: true }); }
}

if (require.main === module) main().catch((error) => { console.error(error.stack); process.exitCode = 1; });

module.exports = { compareTargets, extractGroups };
