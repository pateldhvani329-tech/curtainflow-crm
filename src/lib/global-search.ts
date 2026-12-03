/** Turns what the user typed into a safe ilike pattern, or null when too short to search. */
export function searchPattern(term: string): string | null {
  const clean = term.replace(/[,()%*\\"']/g, " ").replace(/\s+/g, " ").trim();
  if (clean.length < 2) return null;
  return `%${clean}%`;
}
