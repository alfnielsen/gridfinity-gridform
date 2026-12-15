// Keep the first spelling for display, including internal spaces and punctuation.
export function normalizeTags(tags: string[] = []) {
  const unique = new Map<string, string>();
  for (const raw of tags) {
    const tag = raw.trim();
    const key = tag.toLowerCase();
    if (tag && !unique.has(key)) unique.set(key, tag);
  }
  return [...unique.values()];
}

export function matchesModel(model: { name: string; tags: string[] }, query: string, tag: string) {
  const selected = tag.toLowerCase();
  if (selected && !model.tags.some(value => value.toLowerCase() === selected)) return false;
  const text = query.trim().toLowerCase();
  return model.name.toLowerCase().includes(text) ||
    model.tags.some(value => value.toLowerCase().includes(text));
}
