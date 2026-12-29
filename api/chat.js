export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: "Missing OPENAI_API_KEY" });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
    const model = process.env.OPENAI_MODEL || body.model || "chat-latest";
    const systemInstruction = String(body.systemInstruction || "");
    const history = Array.isArray(body.history) ? body.history : [];
    const prompt = String(body.prompt || "");
    const maxTokens = Math.min(Math.max(Number(body.maxOutputTokens) || 512, 64), 1024);

    const messages = [];
    if (systemInstruction) {
      messages.push({ role: "system", content: systemInstruction });
    }

    for (const pair of history) {
      if (Array.isArray(pair) && pair.length >= 2) {
        messages.push({ role: "user", content: String(pair[0] || "") });
        messages.push({ role: "assistant", content: String(pair[1] || "") });
      }
    }
    messages.push({ role: "user", content: prompt });

    const callOpenAI = async (useCompletionTokens) => {
      const payload = { model, messages };
      if (useCompletionTokens) {
        payload.max_completion_tokens = maxTokens;
      } else {
        payload.max_tokens = maxTokens;
      }

      const upstream = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(payload),
      });

      const data = await upstream.json();
      return { upstream, data };
    };

    let { upstream, data } = await callOpenAI(true);
    if (!upstream.ok && /max_completion_tokens|unsupported parameter/i.test(String(data?.error?.message || ""))) {
      ({ upstream, data } = await callOpenAI(false));
    }

    if (!upstream.ok) {
      return res.status(upstream.status).json({
        error: data?.error?.message || "OpenAI request failed",
      });
    }

    const reply = data?.choices?.[0]?.message?.content?.trim() || "";
    return res.status(200).json({ reply });
  } catch (err) {
    return res.status(500).json({ error: err?.message || "Proxy error" });
  }
}
