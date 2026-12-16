// Pure helpers over parsed protobuf messages ({ field: [{ t: wireType, v }] }, see iwa.ts).
import { parseMessage, type Field, type Message } from './iwa.js';

type Msg = Message | undefined;

/** Read a float32 from a wire-type-5 value. */
export const f32 = (x: Field): number => (x.t === 5 ? x.v.readFloatLE(0) : NaN);

/**
 * Field value as a number. Protobuf zero floats arrive as a varint (wire 0) or as fixed32/64
 * (wire 5/1), so every numeric read goes through here.
 */
export function num(m: Msg, k: number, fallback = 0): number {
  const x = m?.[k]?.[0];
  if (!x) return fallback;
  if (x.t === 5) return x.v.readFloatLE(0);
  if (x.t === 1) return x.v.readDoubleLE(0);
  if (x.t === 0) return Number(x.v);
  return fallback; // a length-delimited field is not a number
}

/** First occurrence of a length-delimited field, parsed as a message. */
export function sub(m: Msg, k: number): Message | undefined {
  const x = m?.[k]?.[0];
  return x?.t === 2 ? parseMessage(x.v) : undefined;
}

/** Every occurrence of a repeated length-delimited field, parsed as messages. */
export function subs(m: Msg, k: number): Message[] {
  const out: Message[] = [];
  for (const x of m?.[k] ?? []) if (x.t === 2) out.push(parseMessage(x.v));
  return out;
}

/** Follow a path of field numbers through nested messages; undefined if any step is missing. */
export function at(m: Msg, ...path: number[]): Message | undefined {
  let cur = m;
  for (const k of path) cur = sub(cur, k);
  return cur;
}

/** First occurrence of a length-delimited field as a UTF-8 string. */
export function str(m: Msg, k: number): string | undefined {
  const x = m?.[k]?.[0];
  return x?.t === 2 ? x.v.toString() : undefined;
}

/** A reference message { 1: id }, as the object id (0 when absent). */
export const ref = (m: Msg, k: number): number => num(sub(m, k), 1);
