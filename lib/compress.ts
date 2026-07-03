export async function compressMemories(
  memories: { content: string; topic: string }[],
  groqKey: string
): Promise<string> {
  const items = memories.map((m, i) => `${i + 1}. ${m.content}`).join("\n");
  const messages = [
    {
      role: "system",
      content:
        "Compress a list of related facts about the same person into one dense, accurate summary sentence. Preserve ALL distinct facts — never drop information. Return only the compressed sentence, nothing else.",
    },
    {
      role: "user",
      content: `Compress these ${memories.length} facts into one sentence:\n${items}`,
    },
  ];

  // Primary: BTL Runtime (OpenAI-compatible gateway). Fallback: the supplied Groq key.
  const btlKey = process.env.BTL_API_KEY || process.env.BTL_RUNTIME_KEY;
  const providers: { url: string; key: string; model: string }[] = [];
  if (btlKey) {
    providers.push({
      url: `${process.env.BTL_BASE_URL || "https://api.badtheorylabs.com/v1"}/chat/completions`,
      key: btlKey,
      model: process.env.BTL_MODEL || "btl-2",
    });
  }
  if (groqKey) {
    providers.push({ url: "https://api.groq.com/openai/v1/chat/completions", key: groqKey, model: "llama-3.3-70b-versatile" });
  }

  let lastStatus = 0;
  for (const p of providers) {
    const res = await fetch(p.url, {
      method: "POST",
      headers: { Authorization: `Bearer ${p.key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: p.model, messages, temperature: 0.1, max_tokens: 200 }),
    });
    if (!res.ok) { lastStatus = res.status; continue; }
    const data = await res.json();
    const text = data.choices?.[0]?.message?.content?.trim();
    if (text) return text;
  }
  throw new Error(`Compress API error ${lastStatus || "no provider configured"}`);
}
