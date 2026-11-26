// Reports which live services have keys. Never returns the keys themselves.
export default function handler(req, res) {
  res.status(200).json({
    llm: Boolean(process.env.ANTHROPIC_API_KEY),
    sarvam: Boolean(process.env.SARVAM_API_KEY),
  });
}
