import { join } from 'node:path';
import { coreBoundaryContract } from '../../../tooling/core-boundary-contract';

/**
 * The telemetry core runs in the browser, the server and the edge, so it imports nothing outside
 * itself and names no global that only one runtime has. An adapter that needs one (the exporter,
 * the clock, the ids) lives with its runtime.
 */
const srcDir = import.meta.dirname;

coreBoundaryContract(
  {
    name: 'the telemetry core',
    srcDir,
    why: 'the telemetry core imports nothing outside itself; the clock, the ids and the exporter are ports',
    runtimeFree: true,
  },
  ['attributes.ts', 'trace-context.ts', 'tracer.ts', 'wire.ts', 'otlp.ts', 'model-call.ts'],
);

coreBoundaryContract(
  {
    name: 'the telemetry test support',
    srcDir: join(srcDir, 'testing'),
    withTests: true,
    why: 'the exporter, the clock and the ids of testing/ import the core, nothing else',
    mayImport: ({ specifier }) => /^\.\.\/[^.]/.test(specifier),
  },
  ['index.ts'],
);
