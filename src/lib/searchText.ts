/** Turns typed text into plain search text: removes filter syntax and wildcards so input can never change which records a search looks through. */
export function toSafeSearchTerm(input: string | null | undefined, maxLength = 100): string {
  return (input ?? "").replace(/[,()*%_\\:."'`]/g, " ").replace(/\s+/g, " ").trim().slice(0, maxLength);
}
