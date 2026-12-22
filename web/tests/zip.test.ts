import { test } from "node:test";
import assert from "node:assert/strict";
import { inflateRawSync } from "node:zlib";
import { createZip } from "../src/lib/zip.ts";

test("createZip produces valid PKZIP structure", () => {
  const buf = createZip([
    { name: "hello.txt", content: "SahilPrint test payload" },
    { name: "nested/config.json", content: JSON.stringify({ ok: true }) },
  ]);

  // Local file header magic
  assert.equal(buf.readUInt32LE(0), 0x04034b50);
  // End of central directory magic at tail
  assert.equal(buf.readUInt32LE(buf.length - 22), 0x06054b50);
  // Entry count (EOCD offsets 8 and 10 -> buf.length - 14 and buf.length - 12)
  assert.equal(buf.readUInt16LE(buf.length - 14), 2);
  assert.equal(buf.readUInt16LE(buf.length - 12), 2);

  // Decompress first entry payload
  const compSize = buf.readUInt32LE(18);
  const nameLen = buf.readUInt16LE(26);
  assert.equal(buf.subarray(30, 30 + nameLen).toString("utf8"), "hello.txt");
  const data = inflateRawSync(buf.subarray(30 + nameLen, 30 + nameLen + compSize));
  assert.equal(data.toString("utf8"), "SahilPrint test payload");
});
