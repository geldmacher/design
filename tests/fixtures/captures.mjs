import { deflateSync } from 'node:zlib';

// Build small, real RGB screenshots. Recompute chunk checksums when deliberately
// damaging the compressed stream so the tests reach the row validator.
export function chunk(type, body = Buffer.alloc(0)) {
  const part = Buffer.concat([Buffer.alloc(4), Buffer.from(type), body, Buffer.alloc(4)]);
  part.writeUInt32BE(body.length);
  let crc = 0xffffffff;
  for (const byte of part.subarray(4, -4)) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  part.writeUInt32BE((crc ^ 0xffffffff) >>> 0, part.length - 4);
  return part;
}

export function screenshot(width, height, { compressed, interlace = 0, depth = 8, color = 2, before = [], middle = [] } = {}) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  header[8] = depth;
  header[9] = color;
  header[12] = interlace;
  if (!compressed) {
    const stride = 1 + width * 3;
    const pixels = Buffer.alloc(stride * height, 0x7f);
    for (let y = 0; y < height; y++) pixels[y * stride] = y % 5;
    compressed = deflateSync(pixels);
  }
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header), ...before,
    chunk('IDAT', compressed.subarray(0, 3)), ...middle, chunk('IDAT', compressed.subarray(3)), chunk('IEND'),
  ]);
}
