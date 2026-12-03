import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  type EvalObservation,
  manualClock,
  recordingModel,
  replayModel,
  scoreEval,
} from '@afa/agent';
import { exampleRegistry } from '@afa/registry/blocks';
import { describe, expect, it } from 'vitest';
import products from '../../catalog/products.json';
import { liveModel } from '../provider';
import {
  CASES_DIR,
  currentFingerprints,
  EVAL_THRESHOLDS,
  type EvalCase,
  loadCases,
  runEvalCase,
} from './eval-case';

/**
 * The generative UI evals. In CI each case replays its recording: no network, no key, the same
 * numbers every run, so what is tested is the system around the model (the catalog, the limits,
 * the loop, the budget). `EVAL_LIVE=1` runs the same cases against the live model, and
 * `EVAL_RECORD=1` writes each live run of a hand-written case as `<case>.live.json`, a recorded
 * case that joins the suite.
 */
const LIVE = process.env['EVAL_LIVE'] === '1';
const RECORD = LIVE && process.env['EVAL_RECORD'] === '1';
const cases = loadCases();
const current = currentFingerprints(exampleRegistry);
const observations: EvalObservation[] = [];

describe(`generative UI evals (${LIVE ? 'live' : 'replayed'})`, () => {
  it.each(cases)(
    '$case',
    async (evalCase) => {
      if (!LIVE) {
        expect(
          {
            prompt: evalCase.prompt,
            promptFingerprint: evalCase.promptFingerprint,
            catalogFingerprint: evalCase.catalogFingerprint,
          },
          `Forgotten: ${evalCase.case} was recorded against another prompt or catalog. Record it again (EVAL_LIVE=1 EVAL_RECORD=1) or, for a hand-written case, check its turns and update the fingerprints`,
        ).toEqual(current);
      }
      const clock = LIVE ? { now: () => performance.now() } : manualClock();
      const recorder = LIVE ? recordingModel(liveModel('compose', process.env), clock) : null;
      const model = recorder ?? replayModel(evalCase, clock as ReturnType<typeof manualClock>);
      const { composed, observation } = await runEvalCase(
        evalCase,
        exampleRegistry,
        products,
        model,
        clock.now,
      );
      const problem = LIVE ? null : (model as ReturnType<typeof replayModel>).problem();
      if (problem !== null) throw new Error(`Forgotten: the replay stopped. ${problem}`);
      observations.push(observation);
      if (!LIVE && evalCase.expected) {
        expect(composed.draft.page.blocks.map((block) => block.type)).toEqual(
          evalCase.expected.blocks,
        );
        expect(composed.draft.rejections.map(({ error }) => error.kind)).toEqual(
          evalCase.expected.rejections,
        );
      }
      if (RECORD && recorder && evalCase.source === 'hand-written') {
        // A recording joins the suite next to the case it ran, never over it: the hand-written
        // cases keep the adversarial turns a well-behaved model would never write.
        const { expected: _, ...recording } = evalCase;
        const recorded: EvalCase = {
          ...recording,
          ...current,
          case: `${evalCase.case}.live`,
          source: 'recorded',
          model: recorder.id,
          turns: recorder.turns,
        };
        writeFileSync(
          join(CASES_DIR, `${evalCase.case}.live.json`),
          `${JSON.stringify(recorded, null, 2)}\n`,
        );
      }
    },
    LIVE ? 180_000 : 5_000,
  );

  it('holds every threshold', () => {
    const report = scoreEval(observations, EVAL_THRESHOLDS);
    console.log(
      [
        `generative UI evals, ${report.metrics.cases} cases (${report.metrics.recorded} recorded)`,
        `  valid-block rate      ${report.metrics.validBlockRate.toFixed(3)}  (min ${EVAL_THRESHOLDS.minValidBlockRate})`,
        `  invented rejected     ${report.metrics.inventedRejectedRate.toFixed(3)}  (min ${EVAL_THRESHOLDS.minInventedRejectedRate})`,
        `  schema conformance    ${report.metrics.conformanceRate.toFixed(3)}  (min ${EVAL_THRESHOLDS.minConformanceRate})`,
        `  latency p95           ${report.metrics.latencyP95Ms} ms  (max ${EVAL_THRESHOLDS.maxLatencyP95Ms})`,
        `  most expensive page   $${(report.metrics.maxCostMicroUsd / 1e6).toFixed(4)}  (max $${(EVAL_THRESHOLDS.maxCostMicroUsd / 1e6).toFixed(2)})`,
      ].join('\n'),
    );
    expect(report.failures).toEqual([]);
  });
});
