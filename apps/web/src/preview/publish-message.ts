import type { publishBlock } from '../app/actions';

/** What the preview bar receives from the `publishBlock` action. */
export type PublishAnswer = Awaited<ReturnType<typeof publishBlock>>;

/**
 * What the editor reads after a publish. Every code of the contract has its sentence: a missing
 * one is a type error that names it, in the `default` branch. An INTERNAL error shows its id, the
 * one thing support can look up. A code no case knows (a server deployed before its client) gets
 * a generic sentence at run time.
 */
export function publishMessage(answer: PublishAnswer): string {
  if (answer.ok) return 'Published';
  const { error } = answer;
  switch (error.code) {
    case 'UNKNOWN_BLOCK':
      return 'This block is no longer on the page';
    case 'INVALID_INPUT':
      return 'This block cannot be published from here';
    case 'UNAUTHENTICATED':
      return 'Preview has ended: open it again';
    case 'FORBIDDEN':
      return 'You cannot publish this block';
    case 'RATE_LIMITED':
      return 'Too many publishes: try again in a minute';
    case 'INTERNAL':
      return `Publishing failed (error ${error.errorId})`;
    default: {
      const unreachable: never = error;
      void unreachable;
      return 'Publishing failed: try again';
    }
  }
}
