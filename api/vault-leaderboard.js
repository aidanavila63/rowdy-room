/* Vault Run's world leaderboard backend — a thin wrapper over a Redis
 * sorted set (Upstash Redis, installed from the Vercel Marketplace as the
 * project's Redis integration — this is what "Vercel KV" migrated to).
 * GET  -> { scores: [{name, score, allIns, date}, ...] } (top 10, highest first)
 * POST -> body { name, score, allIns, date }; stores it if it's a valid
 *         positive score, trims the board to the top 50 entries.
 *
 * This is intentionally tolerant of the Redis integration not being
 * provisioned yet (the repo can ship and deploy before anyone adds it from
 * the Vercel Marketplace): if the client can't be constructed, or any call
 * throws, GET returns an empty list and POST returns 503 with a clear
 * message instead of crashing. The client (vr-leaderboard.js) already falls
 * back to a local per-device list whenever this endpoint doesn't behave
 * like a live leaderboard, so neither state ever breaks the game.
 */
const BOARD_KEY = 'vault-run:board';
const MAX_ENTRIES = 50;

function getRedis() {
  try {
    const { Redis } = require('@upstash/redis');
    if (!process.env.KV_REST_API_URL && !process.env.UPSTASH_REDIS_REST_URL) return null;
    return Redis.fromEnv();
  } catch (e) {
    return null;
  }
}

module.exports = async function handler(req, res) {
  res.setHeader('content-type', 'application/json');
  res.setHeader('cache-control', 'no-store');
  const redis = getRedis();

  if (req.method === 'GET') {
    if (!redis) { res.status(200).end(JSON.stringify({ scores: [], note: 'leaderboard backend not configured yet' })); return; }
    try {
      const raw = await redis.zrange(BOARD_KEY, 0, 9, { rev: true });
      const scores = (raw || []).map(function (member) {
        if (typeof member === 'object') return member; /* upstash can auto-parse JSON members */
        try { return JSON.parse(member); } catch (e) { return null; }
      }).filter(Boolean);
      res.status(200).end(JSON.stringify({ scores: scores }));
    } catch (e) {
      res.status(200).end(JSON.stringify({ scores: [], note: 'leaderboard temporarily unavailable' }));
    }
    return;
  }

  if (req.method === 'POST') {
    let body = req.body;
    if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = null; } }
    if (!body || typeof body.score !== 'number' || !(body.score > 0) || !body.name) {
      res.status(400).end(JSON.stringify({ ok: false, error: 'invalid entry' }));
      return;
    }
    const entry = {
      name: String(body.name).slice(0, 24),
      score: Math.max(0, Math.round(body.score)),
      allIns: Math.max(0, Math.round(body.allIns || 0)),
      date: Date.now()
    };
    if (!redis) { res.status(503).end(JSON.stringify({ ok: false, error: 'leaderboard backend not configured yet' })); return; }
    try {
      await redis.zadd(BOARD_KEY, { score: entry.score, member: JSON.stringify(entry) });
      const count = await redis.zcard(BOARD_KEY);
      if (count > MAX_ENTRIES) {
        await redis.zremrangebyrank(BOARD_KEY, 0, count - MAX_ENTRIES - 1);
      }
      res.status(200).end(JSON.stringify({ ok: true }));
    } catch (e) {
      res.status(503).end(JSON.stringify({ ok: false, error: 'leaderboard temporarily unavailable' }));
    }
    return;
  }

  res.status(405).end(JSON.stringify({ ok: false, error: 'method not allowed' }));
};
