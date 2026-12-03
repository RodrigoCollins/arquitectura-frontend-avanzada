import { Suspense } from 'react';
import { PageRenderer } from '../../page-builder/page-renderer';
import { PreviewBar } from '../../preview/preview-bar';
import { plugins } from './plugins';

export default function Care() {
  return (
    <>
      <Suspense fallback={null}>
        <PreviewBar slug="care" />
      </Suspense>
      <PageRenderer slug="care" path="/care" plugins={plugins} />
    </>
  );
}

export const ensureStatic = 'navigation';
