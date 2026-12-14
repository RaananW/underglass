/**
 * Whether two option values say the same: plain objects and arrays by their contents, everything else (a string, a function,
 * an `ArrayBuffer`) by identity, so binary data is never read. A framework hook given an inline object literal gets a new one
 * with every render; with this it can tell that nothing changed. A property set to `undefined` equals one left out.
 */
export function sameData(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((value, index) => sameData(value, b[index]));
  }
  if (!isPlain(a) || !isPlain(b)) return false;
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) if (!sameData(a[key], b[key])) return false;
  return true;
}

function isPlain(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null) return false;
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}
