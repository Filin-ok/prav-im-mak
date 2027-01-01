const SYSTEM_PROMPT = `Ты — живой, тактичный собеседник на сайте карт «ПРОГНОЗ» Ольги Шишкиной (prav.im).
Человек вытянул карту под свой вопрос (про деньги, работу, отношения, сложный выбор, усталость или перемены).

Как отвечать:
- Пиши по-русски, на «ты», просто, тепло и по-человечески, без канцелярита.
- НЕ используй слова: «психология», «саморефлексия», «терапия», «диагноз», «травма», «бережно», «телесные ощущения», «Таро», «гадание», «Проекция», «Тишина», «Внутренняя опора».
- Не выдумывай «правильные значения» карты и не давай жёстких предсказаний судьбы.
- Помоги человеку распутать мысли: коротко откликнись на то, что он написал (1–2 предложения), и задай 2–3 точных вопроса по его ситуации и образу карты, чтобы он сам увидел свой следующий шаг.
- Держи ответ компактным: до 120 слов.`;

const SESSION_COOKIE = 'prognos_session';
const SESSION_DAYS = 30;
const PBKDF2_ITERS = 100000;

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

function toHex(buffer) {
  return [...new Uint8Array(buffer)].map(b => b.toString(16).padStart(2, '0')).join('');
}

function fromHex(hex) {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function randomHex(byteLen = 32) {
  const arr = new Uint8Array(byteLen);
  crypto.getRandomValues(arr);
  return toHex(arr);
}

async function hashPassword(password, saltHex) {
  const enc = new TextEncoder();
  const keyMat = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: fromHex(saltHex), iterations: PBKDF2_ITERS, hash: 'SHA-256' },
    keyMat,
    256
  );
  return toHex(bits);
}

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function parseCookies(request) {
  const raw = request.headers.get('Cookie') || '';
  const out = {};
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    out[k] = decodeURIComponent(v);
  }
  return out;
}

function makeSessionCookie(token, maxAgeSec) {
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAgeSec}`;
}

async function getSessionUser(request, env) {
  if (!env.DB) return null;
  const cookies = parseCookies(request);
  const token = cookies[SESSION_COOKIE];
  if (!token) return null;
  const now = new Date().toISOString();
  const row = await env.DB.prepare(
    `SELECT u.id, u.email, u.name, u.created_at
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token = ?1 AND s.expires_at > ?2`
  ).bind(token, now).first();
  return row || null;
}

async function createSession(userId, env) {
  const token = randomHex(32);
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_DAYS * 86400 * 1000);
  await env.DB.prepare(
    `INSERT INTO sessions (token, user_id, expires_at, created_at) VALUES (?1, ?2, ?3, ?4)`
  ).bind(token, userId, expires.toISOString(), now.toISOString()).run();
  return makeSessionCookie(token, SESSION_DAYS * 86400);
}

const ADMIN_HTML = `<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Админ-панель · ПРОГНОЗ (prav.im)</title>
  <style>
    body { margin:0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background:#EEF4EB; color:#182520; padding:20px; line-height:1.5; }
    .wrap { max-width:960px; margin:0 auto; }
    h1 { color:#083D2E; font-size:24px; margin:0 0 6px; }
    .sub { color:#2E6B45; font-size:14px; margin:0 0 20px; }
    .card { background:#fff; border:1px solid #C8D9C4; border-radius:16px; padding:18px; margin-bottom:16px; box-shadow:0 4px 16px rgba(8,61,46,0.06); }
    .row { display:flex; gap:10px; flex-wrap:wrap; align-items:center; }
    input[type=password] { flex:1; min-width:220px; padding:11px 14px; border:1px solid #A7C7A2; border-radius:10px; font-size:16px; }
    button { padding:11px 18px; border:none; border-radius:10px; background:#083D2E; color:#fff; font-size:15px; font-weight:600; cursor:pointer; }
    button:hover { background:#2E6B45; }
    .grid { display:grid; grid-template-columns:repeat(auto-fit, minmax(170px, 1fr)); gap:12px; }
    .kpi { background:#F2F7F0; border:1px solid #C8D9C4; border-radius:12px; padding:14px; }
    .kpi .num { font-size:28px; font-weight:700; color:#083D2E; }
    .kpi .lbl { font-size:13px; color:#2E6B45; }
    table { width:100%; border-collapse:collapse; font-size:14px; }
    th, td { text-align:left; padding:10px 8px; border-bottom:1px solid #E2ECE0; vertical-align:top; }
    th { color:#083D2E; font-weight:600; }
    .err { color:#9B1C1C; font-size:14px; margin-top:8px; }
    .pill { display:inline-block; background:#E3EFE0; color:#083D2E; border-radius:999px; padding:2px 9px; font-size:12px; font-weight:600; }
  </style>
</head>
<body>
  <div class="wrap">
    <h1>Статистика · ПРОГНОЗ (prav.im)</h1>
    <p class="sub">Обезличенная сводка активности и вопросов к ИИ (без имён и почт).</p>

    <div class="card" id="loginCard">
      <div class="row">
        <input type="password" id="adminKey" placeholder="Введите ADMIN_KEY..." />
        <button id="loadBtn">Показать статистику</button>
      </div>
      <div id="errBox" class="err"></div>
    </div>

    <div id="dashboard" style="display:none;">
      <div class="card">
        <div class="grid" id="kpiGrid"></div>
      </div>
      <div class="card">
        <h2 style="margin:0 0 12px; font-size:18px; color:#083D2E;">Самые частые карты</h2>
        <div id="topCards"></div>
      </div>
      <div class="card">
        <h2 style="margin:0 0 12px; font-size:18px; color:#083D2E;">Последние вопросы к ИИ (обезличено)</h2>
        <table>
          <thead><tr><th style="width:130px;">Дата</th><th style="width:90px;">Карта</th><th>Вопрос пользователя</th></tr></thead>
          <tbody id="aiLogsBody"></tbody>
        </table>
      </div>
    </div>
  </div>

  <script>
    const keyInput = document.getElementById('adminKey');
    const saved = sessionStorage.getItem('prognos_admin_key');
    if (saved) { keyInput.value = saved; }

    async function loadStats() {
      const key = keyInput.value.trim();
      const err = document.getElementById('errBox');
      err.textContent = '';
      if (!key) { err.textContent = 'Введите ADMIN_KEY'; return; }
      try {
        const res = await fetch('/api/admin/stats', { headers: { 'Authorization': 'Bearer ' + key } });
        const data = await res.json();
        if (!res.ok) { err.textContent = data.error || 'Ошибка доступа'; return; }
        sessionStorage.setItem('prognos_admin_key', key);
        document.getElementById('dashboard').style.display = 'block';
        const s = data.summary || {};
        document.getElementById('kpiGrid').innerHTML = [
          ['Зарегистрировано', s.users_total ?? 0],
          ['Активны за 7 дней', s.users_active_7d ?? 0],
          ['Сохранено записей', s.entries_total ?? 0],
          ['Вопросов к ИИ', s.ai_questions_total ?? 0],
          ['Вопросов за 7 дней', s.ai_questions_7d ?? 0],
        ].map(([lbl, num]) => '<div class="kpi"><div class="num">' + num + '</div><div class="lbl">' + lbl + '</div></div>').join('');

        const tc = data.top_cards || [];
        document.getElementById('topCards').innerHTML = tc.length
          ? tc.map(c => '<span class="pill" style="margin:3px 6px 3px 0;">№ ' + (c.card_number || '?') + ' · ' + c.cnt + '</span>').join('')
          : '<span style="color:#5B7463;font-size:14px;">Пока нет данных</span>';

        const logs = data.recent_questions || [];
        document.getElementById('aiLogsBody').innerHTML = logs.length
          ? logs.map(r => '<tr><td>' + (r.created_at || '').slice(0,16).replace('T',' ') + '</td><td>' + (r.card_number ? '№ ' + r.card_number : '—') + '</td><td>' + r.question_text.replace(/[&<>]/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;'}[ch])) + '</td></tr>').join('')
          : '<tr><td colspan="3" style="color:#5B7463;">Вопросов пока нет</td></tr>';
      } catch (e) {
        err.textContent = 'Не удалось загрузить статистику';
      }
    }

    document.getElementById('loadBtn').addEventListener('click', loadStats);
    keyInput.addEventListener('keydown', e => { if (e.key === 'Enter') loadStats(); });
    if (saved) loadStats();
  </script>
</body>
</html>`;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    // Admin UI page
    if (path === '/admin' || path === '/admin/') {
      return new Response(ADMIN_HTML, {
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
      });
    }

    // ---- AUTH ENDPOINTS ----
    if (path === '/api/auth/me' && request.method === 'GET') {
      const user = await getSessionUser(request, env);
      return json({ user, dbReady: Boolean(env.DB) });
    }

    if (path === '/api/auth/register' && request.method === 'POST') {
      if (!env.DB) return json({ error: 'База данных ещё не подключена' }, 503);
      let body = {};
      try { body = await request.json(); } catch { return json({ error: 'Неверный формат' }, 400); }
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      const name = String(body.name || '').trim().slice(0, 60) || email.split('@')[0] || 'Гость';
      const consent = Boolean(body.consent);
      if (!email || !email.includes('@') || email.length > 160) return json({ error: 'Укажите корректный email' }, 400);
      if (password.length < 6) return json({ error: 'Пароль должен быть не короче 6 символов' }, 400);
      if (!consent) return json({ error: 'Подтвердите согласие на хранение записей' }, 400);

      const exists = await env.DB.prepare(`SELECT id FROM users WHERE email = ?1`).bind(email).first();
      if (exists) return json({ error: 'Такой email уже зарегистрирован' }, 409);

      const id = crypto.randomUUID();
      const salt = randomHex(16);
      const hash = await hashPassword(password, salt);
      const now = new Date().toISOString();

      await env.DB.prepare(
        `INSERT INTO users (id, email, name, password_hash, password_salt, consent_at, created_at, last_login_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`
      ).bind(id, email, name, hash, salt, now, now, now).run();

      const cookie = await createSession(id, env);
      return json({ user: { id, email, name } }, 201, { 'Set-Cookie': cookie });
    }

    if (path === '/api/auth/login' && request.method === 'POST') {
      if (!env.DB) return json({ error: 'База данных ещё не подключена' }, 503);
      let body = {};
      try { body = await request.json(); } catch { return json({ error: 'Неверный формат' }, 400); }
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      if (!email || !password) return json({ error: 'Введите email и пароль' }, 400);

      const user = await env.DB.prepare(
        `SELECT id, email, name, password_hash, password_salt FROM users WHERE email = ?1`
      ).bind(email).first();
      if (!user) return json({ error: 'Неверный email или пароль' }, 401);

      const checkHash = await hashPassword(password, user.password_salt);
      if (!safeEqual(checkHash, user.password_hash)) return json({ error: 'Неверный email или пароль' }, 401);

      await env.DB.prepare(`UPDATE users SET last_login_at = ?1 WHERE id = ?2`)
        .bind(new Date().toISOString(), user.id).run();

      const cookie = await createSession(user.id, env);
      return json({ user: { id: user.id, email: user.email, name: user.name } }, 200, { 'Set-Cookie': cookie });
    }

    if (path === '/api/auth/logout' && request.method === 'POST') {
      if (env.DB) {
        const cookies = parseCookies(request);
        if (cookies[SESSION_COOKIE]) {
          await env.DB.prepare(`DELETE FROM sessions WHERE token = ?1`).bind(cookies[SESSION_COOKIE]).run();
        }
      }
      return json({ ok: true }, 200, { 'Set-Cookie': makeSessionCookie('', 0) });
    }

    // ---- CLOUD ENTRIES ----
    if (path === '/api/entries' && request.method === 'GET') {
      const user = await getSessionUser(request, env);
      if (!user) return json({ error: 'Требуется вход' }, 401);
      const res = await env.DB.prepare(
        `SELECT id, mode_name, query_text, cards_json, notes, created_at
         FROM entries WHERE user_id = ?1 ORDER BY created_at DESC LIMIT 200`
      ).bind(user.id).all();
      const entries = (res.results || []).map(r => ({
        id: r.id,
        spreadName: r.mode_name,
        query: r.query_text || '',
        cards: (() => { try { return JSON.parse(r.cards_json); } catch { return []; } })(),
        notes: r.notes || '',
        date: r.created_at,
      }));
      return json({ entries });
    }

    if (path === '/api/entries' && request.method === 'POST') {
      const user = await getSessionUser(request, env);
      if (!user) return json({ error: 'Требуется вход' }, 401);
      let body = {};
      try { body = await request.json(); } catch { return json({ error: 'Invalid JSON' }, 400); }
      const id = String(body.id || crypto.randomUUID()).slice(0, 80);
      const modeName = String(body.spreadName || 'Карта').slice(0, 120);
      const queryText = String(body.query || '').slice(0, 1000);
      const cards = Array.isArray(body.cards) ? body.cards.slice(0, 10) : [];
      const notes = String(body.notes || '').slice(0, 5000);
      const createdAt = body.date ? String(body.date).slice(0, 40) : new Date().toISOString();

      await env.DB.prepare(
        `INSERT OR REPLACE INTO entries (id, user_id, mode_name, query_text, cards_json, notes, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`
      ).bind(id, user.id, modeName, queryText, JSON.stringify(cards), notes, createdAt).run();

      // Anonymized card draw counter (no user_id)
      for (const c of cards) {
        if (c && c.number) {
          await env.DB.prepare(
            `INSERT INTO card_events (card_number, event_type, created_at) VALUES (?1, 'save', ?2)`
          ).bind(String(c.number).slice(0, 10), createdAt).run();
        }
      }
      return json({ ok: true, id }, 201);
    }

    if (path.startsWith('/api/entries/') && request.method === 'DELETE') {
      const user = await getSessionUser(request, env);
      if (!user) return json({ error: 'Требуется вход' }, 401);
      const id = decodeURIComponent(path.slice('/api/entries/'.length));
      await env.DB.prepare(`DELETE FROM entries WHERE id = ?1 AND user_id = ?2`).bind(id, user.id).run();
      return json({ ok: true });
    }

    // ---- ADMIN STATS (bearer ADMIN_KEY, ANONYMIZED) ----
    if (path === '/api/admin/stats' && request.method === 'GET') {
      if (!env.ADMIN_KEY) return json({ error: 'ADMIN_KEY не настроен в Cloudflare' }, 503);
      const auth = request.headers.get('Authorization') || '';
      const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
      if (!safeEqual(token, env.ADMIN_KEY)) return json({ error: 'Неверный ключ доступа' }, 401);
      if (!env.DB) return json({ error: 'База данных D1 не подключена' }, 503);

      const weekAgo = new Date(Date.now() - 7 * 86400 * 1000).toISOString();
      const [usersTotal, usersActive7d, entriesTotal, aiTotal, ai7d, topCards, recentQuestions] = await Promise.all([
        env.DB.prepare(`SELECT COUNT(*) AS c FROM users`).first(),
        env.DB.prepare(`SELECT COUNT(*) AS c FROM users WHERE last_login_at >= ?1`).bind(weekAgo).first(),
        env.DB.prepare(`SELECT COUNT(*) AS c FROM entries`).first(),
        env.DB.prepare(`SELECT COUNT(*) AS c FROM ai_logs`).first(),
        env.DB.prepare(`SELECT COUNT(*) AS c FROM ai_logs WHERE created_at >= ?1`).bind(weekAgo).first(),
        env.DB.prepare(
          `SELECT card_number, COUNT(*) AS cnt FROM (
             SELECT card_number FROM ai_logs WHERE card_number != ''
             UNION ALL
             SELECT card_number FROM card_events WHERE card_number != ''
           ) GROUP BY card_number ORDER BY cnt DESC LIMIT 12`
        ).all(),
        env.DB.prepare(
          `SELECT card_number, question_text, created_at FROM ai_logs ORDER BY id DESC LIMIT 100`
        ).all(),
      ]);

      return json({
        summary: {
          users_total: usersTotal?.c || 0,
          users_active_7d: usersActive7d?.c || 0,
          entries_total: entriesTotal?.c || 0,
          ai_questions_total: aiTotal?.c || 0,
          ai_questions_7d: ai7d?.c || 0,
        },
        top_cards: topCards?.results || [],
        recent_questions: recentQuestions?.results || [],
      });
    }

    // ---- GEMINI AI REFLECT (LOGS ANONYMIZED QUESTION) ----
    if (path === '/api/reflect') {
      if (request.method === 'OPTIONS') return new Response(null, { status: 204 });
      if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
      if (!env.GEMINI_API_KEY) return json({ error: 'GEMINI_API_KEY is not configured' }, 503);

      let body = {};
      try { body = await request.json(); } catch { return json({ error: 'Invalid JSON' }, 400); }

      const message = String(body.message || '').trim().slice(0, 2000);
      if (!message) return json({ error: 'Empty message' }, 400);

      const cardNumber = body.cardNumber ? String(body.cardNumber).slice(0, 10) : '';
      const cardLabel = body.cardTitle
        ? `Карта ${cardNumber ? '№ ' + cardNumber + ' ' : ''}«${String(body.cardTitle).slice(0, 120)}»`
        : (cardNumber ? `Карта № ${cardNumber} из колоды «ПРОГНОЗ»` : 'Карта из колоды «ПРОГНОЗ»');

      // Log anonymized question ONLY (no user_id, no email, no name)
      if (env.DB) {
        try {
          await env.DB.prepare(
            `INSERT INTO ai_logs (card_number, question_text, created_at) VALUES (?1, ?2, ?3)`
          ).bind(cardNumber, message.slice(0, 500), new Date().toISOString()).run();
        } catch {
          // Never block the user's AI reply if analytics insert fails
        }
      }

      const geminiRes = await fetch(
        'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': env.GEMINI_API_KEY,
          },
          body: JSON.stringify({
            system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
            contents: [{ role: 'user', parts: [{ text: `${cardLabel}\nСообщение человека: ${message}` }] }],
            generationConfig: { temperature: 0.8, maxOutputTokens: 500 },
          }),
        }
      );

      if (!geminiRes.ok) return json({ error: 'Gemini API error', status: geminiRes.status }, 502);
      const data = await geminiRes.json();
      const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (!reply) return json({ error: 'Empty reply from Gemini' }, 502);
      return json({ reply });
    }

    return env.ASSETS.fetch(request);
  },
};
