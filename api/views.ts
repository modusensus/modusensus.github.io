// ── 浏览量计数接口（Upstash KV / Redis，替代 Waline pageview）──
// GET  /api/views?paths=/blog/a,/blog/b → { views: { "/blog/a": 12, ... } } 批量读（列表页多行）
// POST /api/views { path }              → { views: N } 自增一次并返回当前值（文章页加载时调用）
// 去重策略：同一次会话内同一路径只自增一次（前端用 sessionStorage 把关，后端不设防）。
// 未配置 KV 变量（如本地开发）时返回 503，前端保持计数隐藏。
import { Redis } from '@upstash/redis';

type Req = {
  method?: string;
  query?: Record<string, string | undefined>;
  body?: { path?: unknown };
};
type Res = {
  status: (code: number) => Res;
  setHeader: (key: string, value: string) => void;
  json: (data: unknown) => void;
};

const kv = Redis.fromEnv();

// 站内路径白名单：以 / 开头的 slug 形路径，防 key 注入
const PATH_RE = /^\/[a-zA-Z0-9\-/]{0,99}$/;
const MAX_BATCH = 40;

function normPath(p: unknown): string {
  if (typeof p !== 'string') return '';
  const s = p.replace(/\/$/, '');
  return PATH_RE.test(s) ? s : '';
}

export default async function handler(req: Req, res: Res) {
  res.setHeader('Cache-Control', 'no-store');

  try {
    if (req.method === 'GET') {
      const raw = typeof req.query?.paths === 'string' ? req.query.paths : '';
      const paths = [...new Set(raw.split(',').map(normPath).filter(Boolean))].slice(0, MAX_BATCH);
      if (!paths.length) return res.status(400).json({ error: 'paths required' });
      const values = await kv.mget<number[]>(paths.map((p) => `stats:views:${p}`));
      const views: Record<string, number> = {};
      paths.forEach((p, i) => { views[p] = Math.max(0, Number(values[i]) || 0); });
      return res.status(200).json({ views });
    }

    if (req.method === 'POST') {
      const path = normPath(req.body?.path);
      if (!path) return res.status(400).json({ error: 'path required' });
      const views = await kv.incr(`stats:views:${path}`);
      return res.status(200).json({ views: Math.max(0, views) });
    }

    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'method not allowed' });
  } catch {
    return res.status(503).json({ error: 'views unavailable' });
  }
}
