import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fingerprintOf } from '@afa/agent';
import { describe, expect, it } from 'vitest';
import { PROMPTS } from './prompts';

/**
 * Every released prompt, pinned by the fingerprint of its text. A prompt is part of the product
 * the way a block version is: evals, traces and recordings name the version they ran with, so a
 * released file is never edited. A change is a new file, `v<n+1>.md`, and a new row here.
 */
const RELEASED: Readonly<Record<string, string>> = {
  'compose-page@1': '4a0bd2f5',
};

const promptsDir = join(import.meta.dirname, 'prompts');
const files = readdirSync(promptsDir).flatMap((id) =>
  readdirSync(join(promptsDir, id)).map((file) => ({
    key: `${id}@${Number(/^v(\d+)\.md$/.exec(file)?.[1])}`,
    text: readFileSync(join(promptsDir, id, file), 'utf8'),
  })),
);

describe('versioned prompts', () => {
  it('pins every prompt file, and names no file that does not exist', () => {
    expect(
      files.map(({ key }) => key).sort(),
      'Forgotten: pin a new prompt file in RELEASED of prompts.contract.test.ts (files are prompts/<id>/v<n>.md)',
    ).toEqual(Object.keys(RELEASED).sort());
  });

  it.each(files)('$key is the text that was released', ({ key, text }) => {
    expect(
      fingerprintOf(text),
      `Forgotten: ${key} is released and never edited. Add the next version as a new file, pin it, and point PROMPTS at it`,
    ).toBe(RELEASED[key]);
  });

  it('runs the latest version of each prompt', () => {
    for (const prompt of Object.values(PROMPTS)) {
      const versions = files
        .filter(({ key }) => key.startsWith(`${prompt.id}@`))
        .map(({ key }) => Number(key.split('@')[1]));
      expect(prompt.version, prompt.id).toBe(Math.max(...versions));
    }
  });
});
