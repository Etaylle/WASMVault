/**
 * Minimal STORE-only ZIP encoder (Phase 11.3).
 *
 * This module writes PKZIP containers deterministically: no compression
 * (method 0 = STORE), fixed last-modified timestamp (1980-01-01 00:00),
 * and entries emitted in caller order. Two invocations with the same
 * input produce byte-identical output, which is a non-negotiable
 * requirement of a reproducibility bundle.
 *
 * The encoder targets the zip 2.0 spec and writes the four structures
 * every consumer understands:
 *   - Local File Header per entry (signature 0x04034b50)
 *   - File data (uncompressed)
 *   - Central Directory Header per entry (signature 0x02014b50)
 *   - End of Central Directory Record (signature 0x06054b50)
 *
 * No Zip64, no spanning, no encryption. The bundles we ship are tens
 * of kilobytes, never hundreds of megabytes.
 */

export interface ZipEntry {
  readonly name: string;
  readonly bytes: Uint8Array;
}

const DOS_DATE_1980_01_01 = 0x0021;
const DOS_TIME_ZERO = 0x0000;
const VERSION_NEEDED = 20;
const VERSION_MADE_BY = 20;
const SIG_LOCAL = 0x04034b50;
const SIG_CENTRAL = 0x02014b50;
const SIG_EOCD = 0x06054b50;

export function encodeZip(entries: readonly ZipEntry[]): Uint8Array {
  const textEncoder = new TextEncoder();
  const records: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = textEncoder.encode(entry.name);
    const crc = crc32(entry.bytes);
    const local = buildLocalHeader(nameBytes, entry.bytes.length, crc);
    records.push(local, entry.bytes);
    central.push(buildCentralHeader(nameBytes, entry.bytes.length, crc, offset));
    offset += local.length + entry.bytes.length;
  }

  const centralOffset = offset;
  let centralSize = 0;
  for (const c of central) centralSize += c.length;
  const eocd = buildEocd(entries.length, centralSize, centralOffset);
  return concat([...records, ...central, eocd]);
}

/**
 * CRC-32 (IEEE 802.3 / PKZIP) of `bytes`. Table-driven, lazily
 * materialised on first call so test environments without the actual
 * constant table still pay the ~1 KB cost only when needed.
 */
export function crc32(bytes: Uint8Array): number {
  const table = getCrcTable();
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = (crc >>> 8) ^ table[(crc ^ bytes[i]!) & 0xff]!;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

let crcTable: Int32Array | null = null;
function getCrcTable(): Int32Array {
  if (crcTable) return crcTable;
  const table = new Int32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c;
  }
  crcTable = table;
  return table;
}

function buildLocalHeader(name: Uint8Array, size: number, crc: number): Uint8Array {
  const out = new Uint8Array(30 + name.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, SIG_LOCAL, true);
  view.setUint16(4, VERSION_NEEDED, true);
  view.setUint16(6, 0, true); // general purpose flag
  view.setUint16(8, 0, true); // compression: STORE
  view.setUint16(10, DOS_TIME_ZERO, true);
  view.setUint16(12, DOS_DATE_1980_01_01, true);
  view.setUint32(14, crc, true);
  view.setUint32(18, size, true); // compressed size = uncompressed size
  view.setUint32(22, size, true);
  view.setUint16(26, name.length, true);
  view.setUint16(28, 0, true); // extra field length
  out.set(name, 30);
  return out;
}

function buildCentralHeader(
  name: Uint8Array,
  size: number,
  crc: number,
  localOffset: number,
): Uint8Array {
  const out = new Uint8Array(46 + name.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, SIG_CENTRAL, true);
  view.setUint16(4, VERSION_MADE_BY, true);
  view.setUint16(6, VERSION_NEEDED, true);
  view.setUint16(8, 0, true);
  view.setUint16(10, 0, true);
  view.setUint16(12, DOS_TIME_ZERO, true);
  view.setUint16(14, DOS_DATE_1980_01_01, true);
  view.setUint32(16, crc, true);
  view.setUint32(20, size, true);
  view.setUint32(24, size, true);
  view.setUint16(28, name.length, true);
  view.setUint16(30, 0, true); // extra field length
  view.setUint16(32, 0, true); // file comment length
  view.setUint16(34, 0, true); // disk number start
  view.setUint16(36, 0, true); // internal file attrs
  view.setUint32(38, 0, true); // external file attrs
  view.setUint32(42, localOffset, true);
  out.set(name, 46);
  return out;
}

function buildEocd(entryCount: number, centralSize: number, centralOffset: number): Uint8Array {
  const out = new Uint8Array(22);
  const view = new DataView(out.buffer);
  view.setUint32(0, SIG_EOCD, true);
  view.setUint16(4, 0, true); // this disk number
  view.setUint16(6, 0, true); // disk with central directory
  view.setUint16(8, entryCount, true);
  view.setUint16(10, entryCount, true);
  view.setUint32(12, centralSize, true);
  view.setUint32(16, centralOffset, true);
  view.setUint16(20, 0, true); // comment length
  return out;
}

function concat(chunks: readonly Uint8Array[]): Uint8Array {
  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Uint8Array(total);
  let i = 0;
  for (const c of chunks) {
    out.set(c, i);
    i += c.length;
  }
  return out;
}
