import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { describe, it } from "node:test";
import { packCrx, readCrx } from "../scripts/crx.mjs";

describe("crx.mjs", () => {
  const key = () => generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey;
  const zip = Buffer.from("PK, or something like it");
  const mine = key();

  it("makes the same file and ID from the same key", () => {
    const crx = packCrx(zip, mine);
    assert.deepEqual(packCrx(zip, mine.export({ type: "pkcs8", format: "pem" })), crx);
    const { id, zip: inside } = readCrx(crx);
    assert.match(id, /^[a-p]{32}$/);
    assert.deepEqual(inside, zip);
    assert.notEqual(readCrx(packCrx(zip, key())).id, id);
  });

  it("notices a changed file", () => {
    const crx = packCrx(zip, mine);
    crx[crx.length - 1] ^= 1;
    assert.throws(() => readCrx(crx), /signature is wrong/);
    assert.throws(() => readCrx(zip), /Not a CRX3 file/);
  });
});
