import { expire, tagScope } from './next-cache';
import { tags } from './tags';

// Type tests, checked by `npm run typecheck`: each `@ts-expect-error` must stay an error.

tagScope('getPage', tags.page('home'), tags.block('hero-1'));
// @ts-expect-error: getPage carries page and block tags, not product tags
tagScope('getPage', tags.product('KETTLE-1'));
// @ts-expect-error: a tag is built by `tags`, or spelled with a declared family
tagScope('loadBlockData', 'prodcut:KETTLE-1');
// @ts-expect-error: no such scope in CACHE_SCOPES
tagScope('getProduct', tags.product('KETTLE-1'));

expire('publishBlock', tags.page('home'));
// @ts-expect-error: publishing a block does not expire products
expire('publishBlock', tags.product('KETTLE-1'));
