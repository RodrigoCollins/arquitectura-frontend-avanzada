import type { Metadata } from 'next';
import { JetBrains_Mono, Schibsted_Grotesk } from 'next/font/google';
import type { ReactNode } from 'react';
import '../styles/tokens.css';
import '../styles/globals.css';

const display = Schibsted_Grotesk({ subsets: ['latin'], variable: '--font-schibsted' });
const mono = JetBrains_Mono({ subsets: ['latin'], variable: '--font-jetbrains' });

export const metadata: Metadata = {
  title: 'Page builder on Server Components',
  description: 'Chapter 3 of Arquitectura frontend avanzada: per-block data, cache and streaming.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${mono.variable}`}>
      <body>
        <div className="shell">
          <p className="shell__meta">
            <span>arquitectura-frontend-avanzada / chapter 3</span>
            <span>registry: hero, product-grid, testimonial</span>
          </p>
          {children}
        </div>
      </body>
    </html>
  );
}
