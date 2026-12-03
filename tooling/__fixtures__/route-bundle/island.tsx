'use client';

import { useState } from 'react';
import { save } from './action';
import { label } from './shared';

declare global {
  namespace NodeJS {
    // As Next.js declares it: a bundler replaces the read with a literal.
    interface ProcessEnv {
      readonly NODE_ENV?: string;
    }
  }
}

export function Island() {
  const [count, setCount] = useState(0);
  if (process.env.NODE_ENV !== 'production') console.log('DEV_ONLY_MARKER');
  const add = () => {
    setCount(count + 1);
    void save(new FormData());
  };
  return (
    <button type="button" onClick={add}>
      {label(count)}
    </button>
  );
}
