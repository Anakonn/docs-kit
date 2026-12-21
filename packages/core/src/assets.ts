import { createHash } from 'node:crypto';
import type { Input, Diagnostic, Snapshot } from './types.js';
import type { Parsed } from './document.js';
import { compare, MiB, problem } from './rules.js';

type Format = [string, (bytes: Buffer) => boolean];
const formats = new Map<string, Format>([
  [
    'png',
    [
      'image/png',
      (b) =>
        b.length >= 45 &&
        b.toString('hex', 0, 8) === '89504e470d0a1a0a' &&
        b.toString('latin1', 12, 16) === 'IHDR' &&
        b.subarray(-8).toString('hex') === '49454e44ae426082',
    ],
  ],
  [
    'jpg',
    [
      'image/jpeg',
      (b) =>
        b.length >= 6 &&
        b.toString('hex', 0, 3) === 'ffd8ff' &&
        b.subarray(-2).toString('hex') === 'ffd9',
    ],
  ],
  [
    'gif',
    [
      'image/gif',
      (b) => b.length >= 14 && /^GIF8[79]a/.test(b.toString('latin1', 0, 6)) && b.at(-1) === 59,
    ],
  ],
  [
    'webp',
    [
      'image/webp',
      (b) =>
        b.length >= 20 &&
        b.toString('latin1', 0, 4) === 'RIFF' &&
        b.toString('latin1', 8, 15) === 'WEBPVP8' &&
        b.readUInt32LE(4) + 8 === b.length,
    ],
  ],
  [
    'pdf',
    [
      'application/pdf',
      (b) =>
        /^%PDF-\d\.\d/.test(b.toString('latin1', 0, 8)) &&
        b.subarray(-1024).toString('latin1').trimEnd().endsWith('%%EOF'),
    ],
  ],
]);

export function inspectAssets(docs: Parsed[], files: Input['files'], issues: Diagnostic[]) {
  const assets: Snapshot['assets'][number][] = [];
  const seen = new Set<string>();
  let total = 0;
  for (const { doc, links, offset } of docs)
    for (const { kind, path, at } of links) {
      if (kind !== 'asset' || seen.has(path)) continue;
      seen.add(path);
      const bytes = files.get(path);
      const [mediaType, check] = formats.get(
        path
          .split('.')
          .at(-1)!
          .replace(/^jpeg$/, 'jpg'),
      )!;
      const position = { line: at.line + offset, column: at.column };
      if (!bytes) {
        issues.push(problem(doc.path, 'asset/invalid', 'Referenced attachment not found.', position));
        continue;
      }
      total += bytes.byteLength;
      if (
        seen.size > 100 ||
        total > 40 * MiB ||
        bytes.byteLength > (path.endsWith('.pdf') ? 20 : 5) * MiB
      ) {
        issues.push(
          problem(
            doc.path,
            'asset/limit',
            'Limit attachments to 100 files, 40 MiB total, 5 MiB per image and 20 MiB per PDF.',
            position,
          ),
        );
      } else if (!check(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength))) {
        issues.push(
          problem(
            doc.path,
            'asset/invalid',
            'The file signature does not match the attachment extension.',
            position,
          ),
        );
      } else {
        assets.push({
          path,
          sha256: createHash('sha256').update(bytes).digest('hex'),
          bytes: bytes.byteLength,
          mediaType,
        });
      }
    }
  return assets.sort((a, b) => compare(a.path, b.path));
}
