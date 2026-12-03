import type { Clock } from '../engine';

export interface SimulatedNetwork<Q, A> {
  /** What the client calls: rejects when the request or its answer does not get through. */
  send(request: Q): Promise<A>;
  /** Cuts the network: every hop fails until `heal`. */
  partition(): void;
  heal(): void;
  /** The server processes the next request, and its answer is lost on the way back. */
  loseNextAnswer(): void;
  /** The next request reaches the server twice (a retry by a proxy, a duplicated packet). */
  duplicateNextRequest(): void;
  /** Requests that reached the server. */
  delivered(): number;
}

/** A copy as the wire would make it: plain data survives, nothing else is shared. */
const wire = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/**
 * A network between a client and a server function, on a fake clock: each hop takes
 * `latency()` ms, so random latencies reorder requests; it can be partitioned, lose an answer
 * after the server acted on the request, or deliver a request twice.
 */
export function simulatedNetwork<Q, A>({
  clock,
  server,
  latency = () => 10,
}: {
  readonly clock: Clock;
  readonly server: (request: Q) => Promise<A>;
  readonly latency?: () => number;
}): SimulatedNetwork<Q, A> {
  let up = true;
  let loseAnswer = false;
  let duplicate = false;
  let delivered = 0;
  const deliver = (request: Q) => {
    delivered += 1;
    return server(wire(request));
  };
  return {
    send: (request) =>
      new Promise<A>((resolve, reject) => {
        clock.after(latency(), () => {
          if (!up) return reject(new Error('network: no route to the server'));
          if (duplicate) {
            duplicate = false;
            void deliver(request).catch(() => undefined);
          }
          const lost = loseAnswer;
          loseAnswer = false;
          deliver(request).then(
            (answer) =>
              clock.after(latency(), () =>
                up && !lost ? resolve(wire(answer)) : reject(new Error('network: answer lost')),
              ),
            (error: unknown) => clock.after(latency(), () => reject(error)),
          );
        });
      }),
    partition: () => {
      up = false;
    },
    heal: () => {
      up = true;
    },
    loseNextAnswer: () => {
      loseAnswer = true;
    },
    duplicateNextRequest: () => {
      duplicate = true;
    },
    delivered: () => delivered,
  };
}
