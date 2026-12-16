// Tiny protobuf encoder for building test messages: enc({ 1: varint(3), 2: f32(1.5), 3: msg({...}) }).
import { parseMessage, type Message } from '../src/keynote/iwa.js';

interface Value {
  wire: number;
  bytes: Buffer;
}
type Fields = Record<string, Value | Value[]>;

const varintBytes = (n: number | bigint): Buffer => {
  let v = BigInt(n);
  const out: number[] = [];
  do {
    let b = Number(v & 0x7fn);
    v >>= 7n;
    if (v) b |= 0x80;
    out.push(b);
  } while (v);
  return Buffer.from(out);
};

export const varint = (n: number): Value => ({
  wire: 0,
  bytes: varintBytes(n),
});
export const f32 = (n: number): Value => {
  const b = Buffer.alloc(4);
  b.writeFloatLE(n);
  return { wire: 5, bytes: b };
};
export const f64 = (n: number): Value => {
  const b = Buffer.alloc(8);
  b.writeDoubleLE(n);
  return { wire: 1, bytes: b };
};
export const text = (s: string): Value => ({ wire: 2, bytes: Buffer.from(s) });
export const msg = (fields: Fields): Value => ({ wire: 2, bytes: enc(fields) });

/** Encode { field: value | [values] } (values from the helpers above) to protobuf bytes. */
export function enc(fields: Fields): Buffer {
  const parts: Buffer[] = [];
  for (const [k, v] of Object.entries(fields))
    for (const x of Array.isArray(v) ? v : [v]) {
      parts.push(varintBytes((BigInt(k) << 3n) | BigInt(x.wire)));
      if (x.wire === 2) parts.push(varintBytes(x.bytes.length));
      parts.push(x.bytes);
    }
  return Buffer.concat(parts);
}

/** Encode then parse, to get the { field: [{ t, v }] } shape the converter helpers take. */
export const parsed = (fields: Fields): Message => parseMessage(enc(fields));
