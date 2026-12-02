import type { Metadata } from 'next';
import { JetBrains_Mono, Schibsted_Grotesk } from 'next/font/google';
import type { ReactNode } from 'react';
import '../styles/tokens.css';
import '../styles/globals.css';

const display = Schibsted_Grotesk({ subsets: ['latin'], variable: '--font-schibsted' });
const mono = JetBrains_Mono({ subsets: ['latin'], variable: '--font-jetbrains' });

export const metadata: Metadata = {
  title: 'Page builder on Server Components',
  description:
    'Chapters 3 and 4 of Arquitectura frontend avanzada: per-block data, cache and streaming, extended by typed plugins.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${mono.variable}`}>
      <body>
        <div className="shell">
          <div className="shell__meta">
            <span>arquitectura-frontend-avanzada / chapter 4</span>
            {/*
              Plain <a>, not next/link, on purpose: each click is a full page load, so a route
              shows only its own bundle and plugins, and a reload is a real one. A <Link> in the
              viewport prefetches the linked route's App Shell in production (next/dist/docs,
              01-app/03-api-reference/02-components/link.md, "prefetch"), and with
              cacheComponents a client navigation keeps the previous route mounted, hidden in
              <Activity> with its state (01-app/03-api-reference/05-config/01-next-config-js/
              cacheComponents.md, "Navigation with Activity"): both would blur the demo.
            */}
            <nav className="shell__nav" aria-label="Pages">
              <a href="/">home: 4 plugins</a>
              <a href="/care">care: 2 plugins</a>
            </nav>
          </div>
          {children}
        </div>
      </body>
    </html>
  );
}
