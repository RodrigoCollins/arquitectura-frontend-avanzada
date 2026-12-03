'use client';

import catalog from './catalog.json';

export function MiniCart() {
  return <p>{catalog.map((product) => product.name).join(', ')}</p>;
}
