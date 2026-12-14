// @ts-expect-error: plain ESM script without type declarations
import { generateFixtures } from '../../scripts/generate-fixtures.mjs';
// @ts-expect-error: plain ESM script without type declarations
import { generateImageFixtures } from '../../scripts/generate-image-fixtures.mjs';

export default async function globalSetup(): Promise<void> {
  await (generateFixtures as () => Promise<string>)();
  await (generateImageFixtures as () => Promise<string>)();
}
