import { Suspense } from 'react';
import { PageRenderer } from '../page-builder/page-renderer';
import { PreviewBar } from '../preview/preview-bar';

export default function Home() {
  return (
    <>
      {/* Draft Mode is request-time data: the bar streams, the cached page stays in the shell. */}
      <Suspense fallback={null}>
        <PreviewBar slug="home" />
      </Suspense>
      <PageRenderer slug="home" />
    </>
  );
}
