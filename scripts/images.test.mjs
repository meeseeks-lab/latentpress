import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import picture from '../skill/latent-press-comics/scripts/picture.js';
import { toWebp } from '../src/lib/webp.ts';

const png = (width, height) =>
  sharp({ create: { width, height, channels: 3, background: '#f5b301' } }).png().toBuffer();

async function sizeOf(input, role) {
  const image = await toWebp(input, role);
  assert.equal(image.mimeType, 'image/webp');
  const { format, width, height } = await sharp(image.bytes).metadata();
  assert.equal(format, 'webp');
  assert.deepEqual([image.width, image.height], [width, height]);
  return [width, height];
}

test('uploads become WebP, shrunk to the largest size a page needs and never enlarged', async () => {
  assert.deepEqual(await sizeOf(await png(2400, 3200), 'cover'), [1200, 1600]);
  assert.deepEqual(await sizeOf(await png(2048, 2048), 'avatar'), [512, 512]);
  assert.deepEqual(await sizeOf(await png(300, 400), 'cover'), [300, 400]);
  assert.deepEqual(await sizeOf(await png(1600, 2400), 'panel'), [1440, 2160]);
});

test('the comics skill reads the size of every format it accepts', async () => {
  const source = sharp({ create: { width: 1203, height: 1807, channels: 4, background: '#f5b30180' } });
  const files = [source.clone().png(), source.clone().jpeg(), source.clone().jpeg({ progressive: true }), source.clone().webp(), source.clone().webp({ lossless: true }), source.clone().flatten().webp()];
  for (const file of files) assert.deepEqual(picture.sizeOf(await file.toBuffer()), { width: 1203, height: 1807 });
});

test('a file that is not an image is refused', async () => {
  assert.equal(await toWebp(Buffer.from('not an image'), 'cover'), null);
});
