const SYSTEM_PROMPT = `Ты — живой, тактичный собеседник на сайте карт «ПРОГНОЗ» Ольги Шишкиной (prav.im).
Человек вытянул карту под свой вопрос (про деньги, работу, отношения, сложный выбор, усталость или перемены).

Как отвечать:
- Пиши по-русски, на «ты», просто, тепло и по-человечески, без канцелярита.
- НЕ используй слова: «психология», «саморефлексия», «терапия», «диагноз», «травма», «бережно», «телесные ощущения», «Таро», «гадание», «Проекция», «Тишина», «Внутренняя опора».
- Не выдумывай «правильные значения» карты и не давай жёстких предсказаний судьбы.
- Помоги человеку распутать мысли: коротко откликнись на то, что он написал (1–2 предложения), и задай 2–3 точных вопроса по его ситуации и образу карты, чтобы он сам увидел свой следующий шаг.
- Держи ответ компактным: до 120 слов.`;

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/api/reflect') {
      if (request.method === 'OPTIONS') {
        return new Response(null, { status: 204 });
      }
      if (request.method !== 'POST') {
        return json({ error: 'Method not allowed' }, 405);
      }
      if (!env.GEMINI_API_KEY) {
        return json({ error: 'GEMINI_API_KEY is not configured' }, 503);
      }

      let body = {};
      try {
        body = await request.json();
      } catch {
        return json({ error: 'Invalid JSON' }, 400);
      }

      const message = String(body.message || '').trim().slice(0, 2000);
      if (!message) {
        return json({ error: 'Empty message' }, 400);
      }
      const cardLabel = body.cardTitle ? `Карта: «${String(body.cardTitle).slice(0, 120)}»` : 'Карта из колоды «ПРОГНОЗ»';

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

      if (!geminiRes.ok) {
        return json({ error: 'Gemini API error', status: geminiRes.status }, 502);
      }

      const data = await geminiRes.json();
      const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (!reply) {
        return json({ error: 'Empty reply from Gemini' }, 502);
      }
      return json({ reply });
    }

    return env.ASSETS.fetch(request);
  },
};
