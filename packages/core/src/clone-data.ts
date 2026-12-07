/**
 * A deep copy of plain data: primitives, arrays and plain objects, which is all the renderer's metrics hold. The same
 * result as `structuredClone` for such data, without requiring every value in it to be serializable by the platform.
 */
export function cloneData<T>(value: T): T {
  if (Array.isArray(value)) return value.map(item => cloneData(item)) as T;
  if (value === null || typeof value !== "object") return value;
  const copy: Record<string, unknown> = {};
  for (const key of Object.keys(value)) {
    const item = cloneData((value as Record<string, unknown>)[key]);
    // Assigning `__proto__` would set the prototype: a layer may have that id, and it is data here.
    if (key === "__proto__") Object.defineProperty(copy, key, { value: item, enumerable: true, configurable: true, writable: true });
    else copy[key] = item;
  }
  return copy as T;
}
