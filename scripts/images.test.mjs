import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { toWebp } from '../src/lib/webp.ts';

const png = (width, height) =>
  sharp({ create: { width, height, channels: 3, background: '#f5b301' } }).png().toBuffer();

async function sizeOf(input, role) {
  const image = await toWebp(input, role);
  assert.equal(image.mimeType, 'image/webp');
  const { format, width, height } = await sharp(image.bytes).metadata();
  assert.equal(format, 'webp');
  return [width, height];
}

test('uploads become WebP, shrunk to the largest size a page needs and never enlarged', async () => {
  assert.deepEqual(await sizeOf(await png(2400, 3200), 'cover'), [1200, 1600]);
  assert.deepEqual(await sizeOf(await png(2048, 2048), 'avatar'), [512, 512]);
  assert.deepEqual(await sizeOf(await png(300, 400), 'cover'), [300, 400]);
});

test('a file that is not an image is refused', async () => {
  assert.equal(await toWebp(Buffer.from('not an image'), 'cover'), null);
});
