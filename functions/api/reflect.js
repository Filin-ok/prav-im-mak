// Cloudflare Pages Function: /api/reflect
// Прокси к Gemini API для ИИ-помощника (ключ хранится строго в секретах Cloudflare: GEMINI_API_KEY)
export async function onRequestPost(context) {
  const { request, env } = context;
  const apiKey = env.GEMINI_API_KEY;

  if (!apiKey) {
    return new Response(
      JSON.stringify({ error: 'GEMINI_API_KEY не задан в настройках Cloudflare Pages.' }),
      { status: 503, headers: { 'Content-Type': 'application/json;charset=utf-8' } }
    );
  }

  try {
    const body = await request.json();
    const userMessage = String(body.message || '').trim();
    const cardTitle = String(body.cardTitle || '').trim();
    const cardFacet = String(body.cardFacet || '').trim();

    if (!userMessage) {
      return new Response(
        JSON.stringify({ error: 'Пустое сообщение.' }),
        { status: 400, headers: { 'Content-Type': 'application/json;charset=utf-8' } }
      );
    }

    const systemPrompt = [
      'Ты — бережный ИИ-помощник для работы с метафорическими ассоциативными картами (МАК Ольги Шишкиной, prav.im).',
      'Твои правила:',
      '1. Не навязывай трактовки и не предсказывай будущее. Смысл карты принадлежит только пользователю.',
      '2. Не ставь диагнозы и не давай категоричных психологических заключений.',
      '3. Отвечай коротко и тепло, задавай 2–3 уточняющих вопроса о чувствах, телесных ощущениях, деталях образа и внутренних ресурсах.',
      cardTitle ? `Текущая карта в фокусе: «${cardTitle}» (${cardFacet}).` : ''
    ].filter(Boolean).join('\n');

    const geminiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: userMessage }] }],
          generationConfig: { temperature: 0.7, maxOutputTokens: 350 }
        })
      }
    );

    if (!geminiRes.ok) {
      return new Response(
        JSON.stringify({ error: 'Ошибка ответа Gemini API.' }),
        { status: 502, headers: { 'Content-Type': 'application/json;charset=utf-8' } }
      );
    }

    const data = await geminiRes.json();
    const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text || 'Попробуйте описать чуть подробнее, какая деталь карты притягивает ваш взгляд.';

    return new Response(
      JSON.stringify({ reply }),
      { status: 200, headers: { 'Content-Type': 'application/json;charset=utf-8' } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: 'Ошибка обработки запроса.' }),
      { status: 500, headers: { 'Content-Type': 'application/json;charset=utf-8' } }
    );
  }
}
