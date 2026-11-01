// Copies the OCR engine, its language data and the QR reader into public/ocr, so browsers load them from
// this site and never from a CDN (ADR-033). Runs before `next dev` and `next build`.
import { copyFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const target = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'ocr');
const inPackage = (name, file) => join(dirname(require.resolve(`${name}/package.json`)), file);

const files = [
  inPackage('tesseract.js', 'dist/worker.min.js'),
  // The worker picks one by what the browser supports.
  ...['relaxedsimd-lstm', 'simd-lstm', 'lstm'].map(build => inPackage('tesseract.js-core', `tesseract-core-${build}.wasm.js`)),
  // best_int holds only the LSTM model, which is all the engine above uses.
  inPackage('@tesseract.js-data/vie', '4.0.0_best_int/vie.traineddata.gz'),
  inPackage('@tesseract.js-data/eng', '4.0.0_best_int/eng.traineddata.gz'),
  require.resolve('zxing-wasm/reader/zxing_reader.wasm'),
];

mkdirSync(target, { recursive: true });
for (const file of files) copyFileSync(file, join(target, file.split(/[\\/]/).pop()));
