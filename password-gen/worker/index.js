/* tools007 — password-gen 用 Worker
 * ルーティング:
 *   /password-gen        → /password-gen/ へ 301
 *   /password-gen/...    → dist/password-gen/... の静的アセット
 *   存在しないパス        → password-gen/404.html を 404 ステータスで返す
 */
const BASE = '/password-gen';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (path === BASE) {
      return Response.redirect(url.origin + BASE + '/' + url.search, 301);
    }

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method Not Allowed', {
        status: 405,
        headers: { Allow: 'GET, HEAD' }
      });
    }

    const res = await env.ASSETS.fetch(request);
    if (res.status !== 404) return withHeaders(res);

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
