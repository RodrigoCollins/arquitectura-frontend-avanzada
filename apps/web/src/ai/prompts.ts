import { readFileSync } from 'node:fs';
import { definePrompt } from '@afa/agent';

/** A released prompt's text, read from its file: `prompts/<id>/v<version>.md`. */
function released(id: string, version: number) {
  const text = readFileSync(new URL(`./prompts/${id}/v${version}.md`, import.meta.url), 'utf8');
  return definePrompt({ id, version, text });
}

/** The prompts the app runs. `prompts.contract.test.ts` pins each file and checks the latest. */
export const PROMPTS = {
  composePage: released('compose-page', 1),
} as const;
