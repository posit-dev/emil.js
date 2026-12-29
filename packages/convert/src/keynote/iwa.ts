// Minimal Keynote .iwa reader: IWA framing + raw snappy + generic protobuf wire parsing.
// No schema: messages are decoded to { field: [values] } and interpreted by the converter.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** One decoded protobuf value: `t` is the wire type, `v` a bigint (varint) or the raw bytes. */
export type Field = { t: 0; v: bigint } | { t: 1 | 2 | 5; v: Buffer };

/** A parsed protobuf message: field number to every occurrence of that field. */
export type Message = Record<number, Field[]>;

export interface Payload {
  type: number;
  data: Buffer;
}

export interface ArchiveObject {
  id: number;
  payloads: Payload[];
}

export interface IndexedObject extends ArchiveObject {
  file: string;
  /** Type of the first payload. */
  type: number | undefined;
}

/** Raw snappy block decompression. */
function snappy(buf: Buffer): Buffer {
  let pos = 0;
  let len = 0;
  for (let shift = 0; ; shift += 7) {
    const b = buf[pos++]!;
    len |= (b & 0x7f) << shift;
    if (!(b & 0x80)) break;
  }
  const out = Buffer.alloc(len);
  let o = 0;
  while (pos < buf.length) {
    const tag = buf[pos++]!;
    const type = tag & 3;
    if (type === 0) {
      let n = tag >> 2;
      if (n >= 60) {
        const extra = n - 59;
        n = 0;
        for (let i = 0; i < extra; i++) n |= buf[pos++]! << (8 * i);
      }
      n += 1;
      buf.copy(out, o, pos, pos + n);
      pos += n;
      o += n;
    } else {
      let n: number;
      let off: number;
      if (type === 1) {
        n = ((tag >> 2) & 7) + 4;
        off = ((tag >> 5) << 8) | buf[pos++]!;
      } else if (type === 2) {
        n = (tag >> 2) + 1;
        off = buf.readUInt16LE(pos);
        pos += 2;
      } else {
        n = (tag >> 2) + 1;
        off = buf.readUInt32LE(pos);
        pos += 4;
      }
      for (let i = 0; i < n; i++, o++) out[o] = out[o - off]!;
    }
  }
  return out;
}

/** Concatenate the decompressed chunks of an .iwa file. */
export function readIwa(path: string): Buffer {
  const buf = readFileSync(path);
  const parts: Buffer[] = [];
  let pos = 0;
  while (pos < buf.length) {
    if (buf[pos] !== 0) throw new Error(`bad IWA chunk header at ${pos}`);
    const len = buf[pos + 1]! | (buf[pos + 2]! << 8) | (buf[pos + 3]! << 16);
    parts.push(snappy(buf.subarray(pos + 4, pos + 4 + len)));
    pos += 4 + len;
  }
  return Buffer.concat(parts);
}

function varint(buf: Buffer, pos: number): [bigint, number] {
  let v = 0n;
  let shift = 0n;
  for (;;) {
    const b = buf[pos++]!;
    v |= BigInt(b & 0x7f) << shift;
    if (!(b & 0x80)) break;
    shift += 7n;
  }
  return [v, pos];
}

/** Parse protobuf wire format into { fieldNumber: [ {t, v} ] } (v: bigint | Buffer). */
export function parseMessage(buf: Buffer): Message {
  const msg: Message = {};
  let pos = 0;
  while (pos < buf.length) {
    let key: bigint;
    [key, pos] = varint(buf, pos);
    const field = Number(key >> 3n);
    const wire = Number(key & 7n);
    let value: Field;
    if (wire === 0) {
      let v: bigint;
      [v, pos] = varint(buf, pos);
      value = { t: 0, v };
    } else if (wire === 1) {
      value = { t: 1, v: buf.subarray(pos, pos + 8) };
      pos += 8;
    } else if (wire === 5) {
      value = { t: 5, v: buf.subarray(pos, pos + 4) };
      pos += 4;
    } else if (wire === 2) {
      let n: bigint;
      [n, pos] = varint(buf, pos);
      value = { t: 2, v: buf.subarray(pos, pos + Number(n)) };
      pos += Number(n);
    } else throw new Error(`unsupported wire type ${wire}`);
    (msg[field] ??= []).push(value);
  }
  return msg;
}

/**
 * Split an archive stream into objects: each is an ArchiveInfo (field 1 = identifier,
 * field 2 = MessageInfo[] with type=1, length=3) followed by its payloads.
 */
export function readObjects(buf: Buffer): ArchiveObject[] {
  const objects: ArchiveObject[] = [];
  let pos = 0;
  while (pos < buf.length) {
    let n: bigint;
    [n, pos] = varint(buf, pos);
    const info = parseMessage(buf.subarray(pos, pos + Number(n)));
    pos += Number(n);
    const id = Number(info[1]![0]!.v);
    const payloads = (info[2] ?? []).map((m) => {
      const mi = parseMessage(m.v as Buffer);
      const type = Number(mi[1]![0]!.v);
      const len = Number(mi[3]![0]!.v);
      const data = buf.subarray(pos, pos + len);
      pos += len;
      return { type, data };
    });
    objects.push({ id, payloads });
  }
  return objects;
}

/**
 * An opened .key package. Object ids are global to the document (references cross files), so
 * lookups go through `get`.
 */
export interface KeyPackage {
  workDir: string;
  indexDir: string;
  dataDir: string;
  /** Names in Data/. */
  dataFiles: string[];
  /** The Keynote build string from Metadata/BuildVersionHistory.plist. */
  buildVersion: string | undefined;
  /** id to object (its first payload's type, and every payload). */
  objects: Map<number, IndexedObject>;
  get(id: number): IndexedObject | undefined;
  /** The objects of one Index file in stream order (name like `Slide-12.iwa`). */
  fileObjects(name: string | undefined): ArchiveObject[];
  indexFiles: string[];
  /** Payload n (default 0) of an object, parsed (cached). */
  message(id: number, n?: number): Message | undefined;
}

/** Open a .key package: unzip it, decode every Index/*.iwa and build one object index. */
export function openKey(
  path: string,
  workDir: string = mkdtempSync(join(tmpdir(), 'key-')),
): KeyPackage {
  execFileSync('unzip', ['-o', '-q', path, '-d', workDir]);
  const indexDir = join(workDir, 'Index');
  const dataDir = join(workDir, 'Data');
  const objects = new Map<number, IndexedObject>();
  const byFile = new Map<string, ArchiveObject[]>();
  for (const name of readdirSync(indexDir)
    .filter((n) => n.endsWith('.iwa'))
    .sort()) {
    const list = readObjects(readIwa(join(indexDir, name)));
    byFile.set(name, list);
    for (const o of list)
      objects.set(o.id, { ...o, file: name, type: o.payloads[0]?.type });
  }
  const cache = new Map<string, Message | undefined>();
  let buildVersion: string | undefined;
  try {
    const plist = readFileSync(
      join(workDir, 'Metadata', 'BuildVersionHistory.plist'),
      'utf8',
    );
    const strings = [...plist.matchAll(/<string>([^<]*)<\/string>/g)].map(
      (m) => m[1]!,
    );
    buildVersion =
      [...strings].reverse().find((s) => /^M\d/.test(s)) ?? strings.at(-1);
  } catch {
    // no build history: leave undefined
  }
  return {
    workDir,
    indexDir,
    dataDir,
    dataFiles: existsSync(dataDir) ? readdirSync(dataDir) : [],
    buildVersion,
    objects,
    get: (id) => objects.get(id),
    fileObjects: (name) => (name ? (byFile.get(name) ?? []) : []),
    indexFiles: [...byFile.keys()],
    message(id, n = 0) {
      const k = `${id}/${n}`;
      if (!cache.has(k)) {
        const p = objects.get(id)?.payloads[n];
        cache.set(k, p ? parseMessage(p.data) : undefined);
      }
      return cache.get(k);
    },
  };
}
