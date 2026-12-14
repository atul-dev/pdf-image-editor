import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const FIXTURE_DIR = join(import.meta.dirname, 'fixtures', 'generated');
export const fixturePath = (name: string) => join(FIXTURE_DIR, name);
export const readFixture = (name: string) => new Uint8Array(readFileSync(fixturePath(name)));

const mm = (v: number) => (v * 72) / 25.4;
export const FIXTURE_SIZES = {
  A4: { width: mm(210), height: mm(297) },
  Letter: { width: 612, height: 792 },
  A4L: { width: mm(297), height: mm(210) },
  A5: { width: mm(148), height: mm(210) },
  Legal: { width: 612, height: 1008 },
  Custom: { width: 400, height: 300 },
};
