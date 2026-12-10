/* POST /api/llm
 * 自然言語の指示から数列・数値を生成（OpenAI 互換ゲートウェイ経由）。
 * 入力はサーバーへ送信され、生成処理のみに使用。保存しない。
 * API キーは Pages の secret（LLM_TOOLS007_KEY）に保存し、クライアントへは一切渡さない。
 */
const MODEL = 'deepseek-v4.1-flash-1017';
const ENDPOINT = 'https://tokendance.space/gateway/v1/chat/completions';
const MAX_PROMPT = 200;

export async function onRequestPost(context) {
  const { request, env } = context;

  let body;
  try { body = await request.json(); } catch { return json({ error: 'bad json' }, 400); }

  const prompt = String(body.prompt || '').trim();
  if (!prompt) return json({ error: 'empty prompt' }, 400);
  if (prompt.length > MAX_PROMPT) return json({ error: 'prompt too long' }, 400);

  const key = env.LLM_TOOLS007_KEY;
  if (!key) return json({ error: 'llm key missing' }, 500);

  const sys = [
    'You are a precise number-sequence generator inside a random-number tool.',
    'Read the user request and produce the requested list of numbers.',
    'Rules:',
    '- Output ONLY a JSON object: {"numbers":[..],"note":"short label"}.',
    '- "numbers" must contain 1 to 100 numbers, integers or decimals.',
    '- No explanation, no markdown, no code fence.',
    '- If the request is unclear, do the most reasonable interpretation.'
  ].join('\n');

  try {
    const payload = {
      model: MODEL,
      messages: [
        { role: 'system', content: sys },
        { role: 'user', content: prompt }
      ],
      max_tokens: 2000,
      temperature: 0.2
    };

    // 推論モデルは時間がかかることがあるため45秒に設定。1回だけ自動再試行する。
    let data = null;
    let upstreamStatus = 0;
    let upstreamText = '';
    for (let attempt = 0; attempt < 2 && !data; attempt++) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 45000);
      try {
        const res = await fetch(ENDPOINT, {
          method: 'POST',
          headers: {
            'Authorization': 'Bearer ' + key,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(payload),
          signal: ctrl.signal
        });
        if (res.ok) {
          data = await res.json();
        } else {
          upstreamStatus = res.status;
          upstreamText = await res.text().catch(() => '');
          // 429/5xx のみ再試行。400系はリクエスト不正なので即時返す
          if (![429, 500, 502, 503, 504].includes(res.status)) break;
        }
      } finally {
        clearTimeout(timer);
      }
    }

    if (!data) {
      return json({ error: 'llm upstream', status: upstreamStatus, message: upstreamText.slice(0, 160) }, 502);
    }

    const parsed = normalize(data);
    if (parsed) return json(parsed, 200, { 'Cache-Control': 'no-store' });

    const raw = data && data.choices && data.choices[0] && data.choices[0].message
      ? String(data.choices[0].message.content || '').slice(0, 200) : '';
    return json({ error: 'parse failed', raw }, 502);
  } catch (e) {
    return json({ error: 'ai error', message: String(e).slice(0, 160) }, 502);
  }
}

export async function onRequestGet() {
  return json({ error: 'method not allowed' }, 405);
}

/* AI 応答から numbers 配列を正規化（形が揺れるため寛容に） */
function normalize(res) {
  if (!res) return null;

  const cands = [
    res.choices && res.choices[0] && res.choices[0].message && res.choices[0].message.content,
    res.response,
    res.result && res.result.response,
    res.result,
    res.output_text
  ];

  for (const c of cands) {
    if (c && typeof c === 'object') {
      if (Array.isArray(c.numbers)) return shape(c.numbers, c.note);
      continue;
    }
    if (typeof c === 'string' && c.trim()) {
      const p = extract(c);
      if (p) return p;
    }
  }

  try { return extract(JSON.stringify(res)); } catch { return null; }
}

function shape(nums, note) {
  const clean = nums
    .map(n => (typeof n === 'number' ? n : parseFloat(String(n).replace(/,/g, ''))))
    .filter(n => Number.isFinite(n))
    .slice(0, 100);
  if (!clean.length) return null;
  return { numbers: clean, note: (typeof note === 'string' ? note.slice(0, 60) : 'AI') };
}

/* 文字列から numbers 配列を取り出す */
function extract(raw) {
  let text = String(raw).trim();
  text = text.replace(/^```[a-z]*\s*/i, '').replace(/```\s*$/, '').trim();

  let obj = null;
  const first = text.indexOf('{'), last = text.lastIndexOf('}');
  if (first >= 0 && last > first) {
    try { obj = JSON.parse(text.slice(first, last + 1)); } catch { obj = null; }
  }
  let nums = obj && Array.isArray(obj.numbers) ? obj.numbers : null;

  if (!nums) {
    const a = text.indexOf('['), b = text.lastIndexOf(']');
    if (a >= 0 && b > a) {
      try { nums = JSON.parse(text.slice(a, b + 1)); } catch { nums = null; }
    }
  }
  if (!nums) {
    const m = text.match(/-?\d+(?:\.\d+)?/g);
    nums = m ? m.map(Number) : null;
  }
  if (!nums || !nums.length) return null;

  nums = nums
    .map(n => (typeof n === 'number' ? n : parseFloat(n)))
    .filter(n => Number.isFinite(n))
    .slice(0, 100);
  if (!nums.length) return null;

  const note = (obj && typeof obj.note === 'string') ? obj.note.slice(0, 60) : 'AI';
  return { numbers: nums, note };
}

function json(obj, status = 200, extra = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...extra }
  });
}