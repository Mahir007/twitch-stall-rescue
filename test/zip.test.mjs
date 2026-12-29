import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { crc32, inflateRawSync } from "node:zlib";
import { packZip } from "../scripts/zip.mjs";

function readZip(zip) {
  const end = zip.length - 22;
  assert.equal(zip.toString("latin1", end, end + 4), "PK\x05\x06");
  let entry = zip.readUInt32LE(end + 16);
  return Array.from({ length: zip.readUInt16LE(end + 10) }, () => {
    assert.equal(zip.toString("latin1", entry, entry + 4), "PK\x01\x02");
    const nameLength = zip.readUInt16LE(entry + 28);
    const name = zip.toString("utf8", entry + 46, entry + 46 + nameLength);
    const local = zip.readUInt32LE(entry + 42);
    assert.equal(zip.toString("latin1", local, local + 4), "PK\x03\x04");
    assert.deepEqual(zip.subarray(local + 4, local + 30), zip.subarray(entry + 6, entry + 32));
    const method = zip.readUInt16LE(entry + 10);
    const start = local + 30 + nameLength;
    const packed = zip.subarray(start, start + zip.readUInt32LE(entry + 20));
    const data = method ? inflateRawSync(packed) : packed;
    assert.equal(data.length, zip.readUInt32LE(entry + 24));
    assert.equal(crc32(data), zip.readUInt32LE(entry + 16));
    const [time, date] = [zip.readUInt16LE(entry + 12), zip.readUInt16LE(entry + 14)];
    entry += 46 + nameLength;
    return { name, method, data: data.toString(), size: packed.length,
      time: [(date >> 9) + 1980, (date >> 5) & 15, date & 31, time >> 11, (time >> 5) & 63, (time & 31) * 2] };
  });
}

describe("zip", () => {
  const text = readFileSync(new URL("../extension/rescue.js", import.meta.url), "utf8");
  const files = [["code.js", Buffer.from(text)], ["icons/16.png", Buffer.from("not really a PNG")]];
  const options = { level: 9, time: "2026-12-29T23:59:58+01:00" };

  it("deflates everything but PNGs", () => {
    const [code, icon] = readZip(packZip(files, options));
    assert.deepEqual([code.name, code.method, code.data], ["code.js", 8, text]);
    assert.deepEqual([icon.name, icon.method, icon.data], ["icons/16.png", 0, "not really a PNG"]);
    assert.deepEqual(code.time, [2026, 12, 29, 22, 59, 58]);
  });

  it("uses the level", () => {
    const [[small], [fast]] = [9, 1].map((level) => readZip(packZip(files, { ...options, level })));
    assert.ok(small.size < fast.size);
  });
});
