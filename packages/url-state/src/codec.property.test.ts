import { createUrlCodec } from './codec';
import { choice, token, tokenSet } from './kinds';
import { urlContract } from './testing';
import { defineUrlVersion } from './version';

const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const v1 = defineUrlVersion({
  version: 1,
  fields: {
    tab: choice(['outline', 'notes'], 'outline'),
    block: token({ pattern: ID, maxLength: 64 }),
  },
});
const v2 = defineUrlVersion({
  version: 2,
  fields: {
    panel: token({ pattern: ID, maxLength: 64 }),
    select: tokenSet({ pattern: ID, maxLength: 64, maxItems: 8 }),
  },
  migrate: {
    from: v1,
    up: ({ tab, block }) => ({
      panel: tab === 'outline' ? '' : tab,
      select: block === '' ? [] : [block],
    }),
  },
});
const codec = createUrlCodec(v2);

urlContract('a two-version codec', codec, {
  released: codec.describe(),
  links: [
    { search: '', state: { panel: '', select: [] }, canonical: '' },
    {
      search: '?tab=notes&block=grid-1',
      state: { panel: 'notes', select: ['grid-1'] },
      canonical: 'v=2&panel=notes&select=grid-1',
    },
  ],
});
