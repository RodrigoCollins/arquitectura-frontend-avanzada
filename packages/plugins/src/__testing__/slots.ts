/**
 * The slots the core's own tests run against. It augments `Slots` only in the program of the
 * packages (root tsconfig); the web app declares its own in `apps/web/src/plugin-host/slots.ts`.
 */
declare module '../slots' {
  interface Slots {
    'test.actions': { readonly props: { readonly path: string } };
    'test.panels': { readonly props: { readonly count: number }; readonly label: string };
  }
  interface Register {
    readonly node: string;
  }
}

export {};
