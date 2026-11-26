// Reports which live services have keys. Never returns the keys themselves.
export default function handler(req, res) {
  const llm = process.env.ANTHROPIC_API_KEY ? "Claude" : process.env.OPENAI_API_KEY ? "OpenAI" : null;
  res.status(200).json({ llm: Boolean(llm), llmName: llm, sarvam: Boolean(process.env.SARVAM_API_KEY) });
}
