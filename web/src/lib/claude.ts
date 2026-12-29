// Chamada mínima à Messages API do Claude, sem SDK (fetch puro).
// Usa tool_choice forçado pra garantir saída estruturada, sem parsing de texto livre.

const ANTHROPIC_MODEL = "claude-haiku-5-5";

export async function classificarComClaude<T>(opts: {
  system: string;
  // Texto, ou blocos de conteúdo quando há imagem/PDF junto.
  prompt: string | Record<string, unknown>[];
  toolName: string;
  toolDescription: string;
  inputSchema: Record<string, unknown>;
}): Promise<T> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY não configurada.");

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: ANTHROPIC_MODEL,
      max_tokens: 2048,
      system: opts.system,
      messages: [{ role: "user", content: opts.prompt }],
      tools: [{ name: opts.toolName, description: opts.toolDescription, input_schema: opts.inputSchema }],
      tool_choice: { type: "tool", name: opts.toolName },
    }),
  });

  if (!res.ok) {
    const texto = await res.text();
    throw new Error(`Claude API ${res.status}: ${texto}`);
  }

  const json = await res.json() as { content: { type: string; input?: unknown }[] };
  const toolUse = json.content.find((c) => c.type === "tool_use");
  if (!toolUse) throw new Error("Claude não retornou tool_use.");
  return toolUse.input as T;
}
