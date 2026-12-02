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
