// Signs a zip as a .crx for Chrome and Edge. As a command, checks a .crx and prints its extension ID:
//   node scripts/crx.mjs <file.crx>
// Format: https://chromium.googlesource.com/chromium/src/+/main/components/crx_file/crx3.proto
import { createHash, createPublicKey, sign, verify } from "node:crypto";
import { readFileSync } from "node:fs";

const uint32 = (value) => { const bytes = Buffer.alloc(4); bytes.writeUInt32LE(value); return bytes; };
const varint = (value) => (value < 128 ? [value] : [(value % 128) | 128, ...varint(Math.floor(value / 128))]);
const field = (number, data) => Buffer.concat([Buffer.from([...varint(number * 8 + 2), ...varint(data.length)]), data]);

const binaryId = (publicKey) => createHash("sha256").update(publicKey).digest().subarray(0, 16);
const letters = (id) => id.toString("hex").replace(/./g, (digit) => String.fromCharCode(97 + parseInt(digit, 16)));
const signedPart = (id, zip) => Buffer.concat([Buffer.from("CRX3 SignedData\0"), uint32(id.length), id, zip]);

export function packCrx(zip, privateKey) {
  const publicKey = createPublicKey(privateKey).export({ type: "spki", format: "der" });
  const id = field(1, binaryId(publicKey));
  const signature = sign("sha256", signedPart(id, zip), privateKey);
  const header = Buffer.concat([field(2, Buffer.concat([field(1, publicKey), field(2, signature)])), field(10000, id)]);
  return Buffer.concat([Buffer.from("Cr24"), uint32(3), uint32(header.length), header, zip]);
}

function readFields(data) {
  const fields = {};
  let position = 0;
  const read = () => {
    let value = 0;
    for (let scale = 1; ; scale *= 128) {
      const byte = data[position++];
      value += (byte & 127) * scale;
      if (byte < 128) return value;
      if (byte === undefined) throw new Error("The file is cut short");
    }
  };
  while (position < data.length) {
    const number = Math.floor(read() / 8);
    const length = read();
    fields[number] = data.subarray(position, position += length);
  }
  return fields;
}

export function readCrx(crx) {
  if (crx.toString("latin1", 0, 4) !== "Cr24" || crx.readUInt32LE(4) !== 3) throw new Error("Not a CRX3 file");
  const end = 12 + crx.readUInt32LE(8);
  const header = readFields(crx.subarray(12, end));
  const { 1: publicKey, 2: signature } = readFields(header[2]);
  const zip = crx.subarray(end);
  const id = binaryId(publicKey);
  const key = createPublicKey({ key: publicKey, type: "spki", format: "der" });
  if (!id.equals(readFields(header[10000])[1]) || !verify("sha256", signedPart(header[10000], zip), key, signature)) {
    throw new Error("The signature is wrong");
  }
  return { id: letters(id), zip };
}

if (import.meta.main) console.log(readCrx(readFileSync(process.argv[2])).id);
