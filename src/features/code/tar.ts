/** Minimal ustar writer: regular files only, UTF-8 names and contents. DartPad loads projects from a tar archive (`?url=`). */

const encoder = new TextEncoder();
const BLOCK = 512;

function field(header: Uint8Array, offset: number, length: number, text: string): void {
  header.set(encoder.encode(text).subarray(0, length), offset);
}

/** Name > 100 bytes goes to the `prefix` field (split at a slash); throws if it cannot fit. */
function splitName(path: string): { name: string; prefix: string } {
  if (encoder.encode(path).length <= 100) return { name: path, prefix: "" };
  for (let i = path.indexOf("/"); i !== -1; i = path.indexOf("/", i + 1)) {
    const prefix = path.slice(0, i);
    const name = path.slice(i + 1);
    if (encoder.encode(name).length <= 100 && encoder.encode(prefix).length <= 155) return { name, prefix };
  }
  throw new Error(`Path too long for a tar archive: ${path}`);
}

export function makeTar(files: readonly { path: string; content: string }[]): Uint8Array {
  const chunks: Uint8Array[] = [];
  for (const file of files) {
    const body = encoder.encode(file.content);
    const { name, prefix } = splitName(file.path);
    const header = new Uint8Array(BLOCK);
    field(header, 0, 100, name);
    field(header, 100, 8, "0000644\0");
    field(header, 108, 8, "0000000\0");
    field(header, 116, 8, "0000000\0");
    field(header, 124, 12, `${body.length.toString(8).padStart(11, "0")}\0`);
    field(header, 136, 12, "00000000000\0");
    header.fill(0x20, 148, 156); // checksum is computed with this field as spaces
    header[156] = 0x30; // '0' regular file
    field(header, 257, 6, "ustar\0");
    field(header, 263, 2, "00");
    field(header, 345, 155, prefix);
    const sum = header.reduce((a, b) => a + b, 0);
    field(header, 148, 8, `${sum.toString(8).padStart(6, "0")}\0 `);
    chunks.push(header, body, new Uint8Array((BLOCK - (body.length % BLOCK)) % BLOCK));
  }
  chunks.push(new Uint8Array(BLOCK * 2)); // end of archive
  const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}
