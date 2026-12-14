/** `sameData` (`packages/ui/src/shared/same-data.ts`): how the framework hooks tell an inline option object with the same contents from a changed one. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { sameData } from "../../packages/ui/src/shared/same-data.ts";

test("plain data is compared by contents, binary data by identity", () => {
  const data = new ArrayBuffer(8), parts = (extra = {}) => ({ knobCap: { source: { data }, bounds: { low: [0, 0, 0], high: [1, 1, 1] }, ...extra } });
  assert.equal(sameData(parts(), parts()), true);
  assert.equal(sameData(undefined, undefined), true);
  assert.equal(sameData(parts({ scale: undefined }), parts()), true, "undefined is the same as left out");
  assert.equal(sameData(parts({ scale: 2 }), parts()), false);
  assert.equal(sameData(parts({ bounds: { low: [0, 0, 0], high: [1, 1, 2] } }), parts()), false);
  assert.equal(sameData(parts({ source: { data: new ArrayBuffer(8) } }), parts()), false, "another buffer");
  assert.equal(sameData(parts(), undefined), false);
  assert.equal(sameData([], {}), false);
  assert.equal(sameData([1], [1, 2]), false);
});
