const cache = new Map<string, string>();

export async function translateText(
  text: string,
  source: string,
  target: string
): Promise<string | null> {
  if (source === target) return text;

  const key = `${source}|${target}|${text}`;
  const hit = cache.get(key);
  if (hit) return hit;

  try {
    const res = await fetch('/api/translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, source, target }),
    });
    if (!res.ok) return null;
    const { translated } = await res.json();
    if (typeof translated !== 'string') return null;
    if (cache.size > 300) cache.clear();
    cache.set(key, translated);
    return translated;
  } catch {
    return null;
  }
}