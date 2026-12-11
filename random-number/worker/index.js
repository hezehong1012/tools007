/* tools007 — Cloudflare Worker（静的アセット + 乱数ツールの API）
 *
 * ルーティング:
 *   /                     → dist/index.html（ツール一覧ハブ）
 *   /random-number/       → dist/random-number/index.html（日本語トップ）
 *   /random-number/api/llm→ LLM 生成 API（秘密鍵は secret LLM_TOOLS007_KEY）
 *   その他                → dist 内の静的ファイル、無ければ 404.html
 *
 * アセットは dist をそのまま公開するので、URL パスと dist 内のパスが一致する。
 */
import { handleLlm, json } from './llm.js';

const BASE = '/random-number';
const PRIVACY_REDIRECT = /^\/random-number\/(hi|id|pt-br|es|ar|vi|de|fr)\/privacy\/?$/;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    // /random-number → /random-number/（相対リンクの基準を揃える）
    if (path === BASE) {
      return Response.redirect(url.origin + BASE + '/' + url.search, 301);
    }

    // 隐私页只保留日/中/英，其余语言统一 301 到英文
    if (PRIVACY_REDIRECT.test(path)) {
      return Response.redirect(url.origin + BASE + '/en/privacy/' + url.search, 301);
    }

    // API
    if (path === BASE + '/api/llm') {
      if (request.method === 'POST') return handleLlm(request, env);
      return json({ error: 'method not allowed' }, 405);
    }
    if (path.startsWith(BASE + '/api/')) {
      return json({ error: 'not found' }, 404);
    }

    // 静的アセット（GET/HEAD のみ）
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
    }

    const res = await env.ASSETS.fetch(request);
    if (res.status !== 404) return withHeaders(res);

    // 404 はサイト内の 404 ページを 404 ステータスで返す
    const nf = await env.ASSETS.fetch(new URL(BASE + '/404.html', url.origin));
    if (nf.ok) {
      return new Response(nf.body, {
        status: 404,
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }
      });
    }
    return new Response('Not Found', { status: 404 });
  }
};

function withHeaders(res) {
  const ct = res.headers.get('Content-Type') || '';
  if (!ct.startsWith('text/html')) return res;
  const h = new Headers(res.headers);
  h.set('X-Content-Type-Options', 'nosniff');
  return new Response(res.body, { status: res.status, headers: h });
}
