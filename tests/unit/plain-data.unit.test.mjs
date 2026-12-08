/**
 * `cloneData` and `matrixValues`: the plain forms core uses in place of `structuredClone` and `toFloat64Array()` must
 * give the same data.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { cloneData } from "../../packages/core/src/clone-data.ts";
import { matrixValues } from "../../packages/core/src/native.ts";

test("cloneData copies plain data as structuredClone does", () => {
  const perLayer = Object.create(null);
  perLayer.one = { captures: 1 };
  const data = { count: -0, missing: undefined, none: null, nan: NaN, text: "a", flags: [true, [1, 2]], last: { pixels: [[1, 2, 3, 4]] }, perLayer };
  const copy = cloneData(data);
  assert.deepEqual(copy, structuredClone(data));
  assert.ok(Object.is(copy.count, -0));
  assert.ok("missing" in copy);
  copy.last.pixels[0][0] = 9;
  copy.perLayer.one.captures = 9;
  assert.equal(data.last.pixels[0][0], 1);
  assert.equal(perLayer.one.captures, 1);
});

test("cloneData keeps a `__proto__` key as data", () => {
  const perLayer = Object.create(null);
  perLayer["__proto__"] = { captures: 2 };
  const copy = cloneData({ perLayer }).perLayer;
  assert.deepEqual(Object.keys(copy), ["__proto__"]);
  assert.equal(Object.getPrototypeOf(copy), Object.prototype);
  assert.deepEqual(Object.getOwnPropertyDescriptor(copy, "__proto__").value, { captures: 2 });
});

test("matrixValues lists the 16 fields in toFloat64Array order", () => {
  const fields = {};
  for (let column = 1; column <= 4; column++) for (let row = 1; row <= 4; row++) fields[`m${column}${row}`] = column * 10 + row;
  assert.deepEqual(matrixValues(fields), [11, 12, 13, 14, 21, 22, 23, 24, 31, 32, 33, 34, 41, 42, 43, 44]);
});
