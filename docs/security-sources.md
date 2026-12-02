# Security sources (chapter 6)

Facts the chapter "La frontera servidor-cliente es una frontera de seguridad" may cite, each with
the primary source it was checked against on 2026-12-02. The repository pins React 19.3.1 and
Next.js 16.4.6. Describe the vulnerabilities at the level of these advisories only: no exploit,
no payload, no reproduction.

## React2Shell: CVE-2025-55182 (React) and CVE-2025-66478 (Next.js)

- Published 2025-12-03 by the React team: "There is an unauthenticated remote code execution
  vulnerability in React Server Components." "An unauthenticated attacker could craft a malicious
  HTTP request to any Server Function endpoint that, when deserialized by React, achieves remote
  code execution on the server." CVSS 10.0.
  https://react.dev/blog/2025/12/03/critical-security-vulnerability-in-react-server-components
- Affected packages: `react-server-dom-webpack`, `react-server-dom-parcel`,
  `react-server-dom-turbopack`, versions 19.0, 19.1.0, 19.1.1 and 19.2.0; fixed in 19.0.1, 19.1.2
  and 19.2.1 (same post).
- "Even if your app does not implement any React Server Function endpoints it may still be
  vulnerable if your app supports React Server Components." An app whose React code uses no
  server, or no framework or bundler that supports RSC, is not affected (same post).
- Class: CWE-502, Deserialization of Untrusted Data. NVD: "The vulnerable code unsafely
  deserializes payloads from HTTP requests to Server Function endpoints." Published 2025-12-03;
  added to the CISA Known Exploited Vulnerabilities catalog on 2025-12-05.
  https://nvd.nist.gov/vuln/detail/CVE-2025-55182 (read through the NVD 2.0 API:
  https://services.nvd.nist.gov/rest/json/cves/2.0?cveId=CVE-2025-55182)
- GitHub advisory GHSA-fv66-9v8q-g76r, critical, CWE-502.
  https://github.com/advisories/GHSA-fv66-9v8q-g76r
- Next.js advisory, 2025-12-03: "The vulnerable RSC protocol allowed untrusted inputs to influence
  server-side execution behavior." Affected: App Router apps on Next.js 15.x, 16.x and
  14.3.0-canary.77 and later canaries; "Next.js 13.x, Next.js 14.x stable, Pages Router
  applications, and the Edge Runtime are not affected." Fixed in 15.0.5, 15.1.9, 15.2.6, 15.3.6,
  15.4.8, 15.5.7, 16.0.7. "There is no workaround—upgrading to a patched version is required."
  Update of 2025-12-06: apps online and unpatched as of 2025-12-04 13:00 PT should rotate their
  secrets. "We are intentionally limiting technical detail in this advisory."
  https://nextjs.org/blog/CVE-2025-66478
- Next.js GitHub advisory GHSA-9qr9-h5gf-34mp: CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:C/C:H/I:H/A:H (10.0),
  CWE-502. https://github.com/vercel/next.js/security/advisories/GHSA-9qr9-h5gf-34mp
- NVD rejects CVE-2025-66478: "This CVE is a duplicate of CVE-2025-55182." Cite CVE-2025-55182 as
  the vulnerability and the Next.js advisory as its downstream impact.
  https://services.nvd.nist.gov/rest/json/cves/2.0?cveId=CVE-2025-66478

## The follow-ups

- 2025-12-11 (updated 2026-01-26), React: CVE-2025-55184 and CVE-2025-67779, denial of service,
  high, CVSS 7.5 ("can cause an infinite loop that hangs the server process"); CVE-2025-55183,
  source code exposure, medium, CVSS 5.3 ("may unsafely return the source code of any Server
  Function"; "Only secrets in source code may be exposed, but runtime secrets such as
  `process.env.SECRET` are not affected"); CVE-2026-23864 (2026-01-26), denial of service, CVSS
  7.5.
  https://react.dev/blog/2025/12/11/denial-of-service-and-source-code-exposure-in-react-server-components
- 2026-10-14, React GHSA-xqc2-xf4c-x3h3 (CVE-2026-126187), critical remote code execution in
  React Server Components, "only affects extremely rare cases where responses transport multiple
  typed arrays and an attacker-controlled value"; fixed in 19.0.9, 19.1.10, 19.2.9 and 19.3.1.
  React 19.3.1, the version this repository pins, is the fixed one.
  https://github.com/react/react/security/advisories/GHSA-xqc2-xf4c-x3h3 (the old
  `github.com/facebook/react/...` link redirects there)
  - CVE id checked on 2026-12-02 against three records, all of which name CVE-2026-126187: the
    React repository advisory (published 2026-10-14, read through
    https://api.github.com/repos/facebook/react/security-advisories/GHSA-xqc2-xf4c-x3h3), the
    GitHub Advisory Database entry (published there 2026-11-10, critical; affected
    `react-server-dom-webpack`, `-parcel` and `-turbopack` from 19.0.0, fixed in the four versions
    above) https://github.com/advisories/GHSA-xqc2-xf4c-x3h3, and NVD (published 2026-11-10,
    status "Deferred", CWE-502, CVSS 4.0 base score 9.5 critical from the GitHub CNA)
    https://nvd.nist.gov/vuln/detail/CVE-2026-126187 (read through
    https://services.nvd.nist.gov/rest/json/cves/2.0?cveId=CVE-2026-126187).
- 2026-10-14, Next.js GHSA-673q-mjm6-r5xr, critical remote code execution in `use cache`
  functions returning typed arrays, fixed in 16.4.1; GHSA-p3m5-59mp-jv5r, denial of service "in
  App Router using Server Actions", fixed in 16.4.1 and 15.5.28: "Applications using Pages Router
  or not using Server Actions are not vulnerable."
  https://github.com/vercel/next.js/security/advisories/GHSA-673q-mjm6-r5xr
  https://github.com/vercel/next.js/security/advisories/GHSA-p3m5-59mp-jv5r
- 2026-11-03, the latest Next.js advisories before this slice (seven medium, fixed in 16.4.5).
  Next.js 16.4.6 (released 2026-11-09) is past every fix listed on
  https://github.com/vercel/next.js/security/advisories as of 2026-12-02.
- Next.js ships its own build of the React server packages (`next/dist/compiled/`; in 16.4.6 the
  bundled React reports `19.3.0-canary-278794d7-20261002`). The server runtime of an App Router
  app is patched by upgrading `next`, not by the app's own `react` version: follow the Next.js
  advisory for the fixed `next` version.

## The Next.js security release program

- Announced 2026-07-13: "roughly once a month, we'll publish advance notice of upcoming security
  releases here on the Next.js blog", with the expected timeline and the highest anticipated
  severity, so hosting providers can deploy mitigations such as firewall rules first. Urgent or
  exploited issues still get ad-hoc patches. The first scheduled release targeted 2026-07-21
  (patches for 16.2 and 15.5). https://nextjs.org/blog/next-security-release-program

## What the framework does for a Server Function (Next.js 16.4.6 docs)

Bundled in `node_modules/next/dist/docs/01-app/`; the same pages are on nextjs.org/docs.

- Every action is a public endpoint: "the `'use server'` directive tells the compiler to swap the
  function's implementation in client bundles for a reference (an action ID plus a dispatcher)
  that POSTs back to the server. The implementation stays on the server, but the route is
  reachable to anyone who can send the same POST. Treat every action as an untrusted entry
  point." (`02-guides/server-actions.md`, "Security";
  https://nextjs.org/docs/app/guides/server-actions)
- Action IDs: "encrypted, non-deterministic IDs", "cached for a maximum of 14 days"; unused
  actions are removed from the client bundle "and will not create a public endpoint". "You should
  still treat Server Actions as reachable via direct POST requests and verify authentication and
  authorization inside each one." (`02-guides/data-security.md`, "Built-in Server Actions
  Security features"; https://nextjs.org/docs/app/guides/data-security)
- Closures: variables captured by an inline action "are sent to the client and back to the
  server"; Next.js encrypts them with a key generated per build (set
  `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY`, a base64 AES key of 16, 24 or 32 bytes, when several
  instances serve one build). "We don't recommend relying on encryption alone to prevent
  sensitive values from being exposed on the client." (`data-security.md`, "Closures and
  encryption")
- CSRF: actions accept only `POST`; Next.js compares the `Origin` header with `Host` (or
  `X-Forwarded-Host`) and rejects a mismatch; `serverActions.allowedOrigins` adds hosts behind a
  proxy. "A request that carries no `Origin` header at all is allowed through with a warning
  rather than rejected." (`03-api-reference/05-config/01-next-config-js/serverActions.md`;
  https://nextjs.org/docs/app/api-reference/config/next-config-js/serverActions)
- Body size: 1 MB by default (`serverActions.bodySizeLimit`), measured on the raw request body
  (same page).
- Inside every action, the framework does not do it for you: "Authenticate and authorize",
  "Validate inputs", "Constrain return values". "Render-time gating (only rendering a form on an
  authenticated page) is not a security boundary." "Schema validation (zod or similar) only
  checks the _shape_ of the input. A well-formed `Item` object can still refer to a row the caller
  does not own." (`server-actions.md`, "Security")
- `server-only`: "causing a build error if the module is imported in the client environment."
  Only `NEXT_PUBLIC_` variables reach the client bundle; others are replaced with an empty string.
  "Functions and classes are already blocked from being passed to Client Components by default."
  (`data-security.md`; `01-getting-started/05-server-and-client-components.md`)
- React: "Arguments to Server Functions are fully client-controlled. For security, always treat
  them as untrusted input". Arguments and return values must be serializable: no functions other
  than Server Functions, no classes or class instances (other than the listed built-ins), no
  null-prototype objects. https://react.dev/reference/rsc/use-server

## Taint APIs: not used here

- React: "This API is experimental and is not available in a stable version of React yet."
  "Do not rely solely on tainting for security." A derived value (upper-cased, concatenated,
  base64) is not tainted.
  https://react.dev/reference/react/experimental_taintUniqueValue
  https://react.dev/reference/react/experimental_taintObjectReference
- Next.js 16.4.6: `experimental.taint` is marked `version: experimental`; enabling it "also enables
  the React `experimental` channel for `app` directory". (`03-api-reference/05-config/
  01-next-config-js/taint.md`)
- Checked in this install: the stable `react@19.3.1` exports neither function; they exist only in
  Next.js's bundled `react-experimental`, and their types only in
  `@types/react/experimental.d.ts`. Turning them on would switch the whole app to the
  experimental channel, so the repository does not depend on them. Its own checks instead: no
  module a client island reaches reads a non-public `process.env` (static), and a server
  function's value and error are plain data (at run time and in the types).

## Not verified

- The exact internals of the Flight deserialization flaw: the advisories withhold them on purpose,
  and the chapter should not go further.
- Exploitation details reported by third parties (AWS, Akamai, Fastly blogs linked from the
  Next.js advisory) were not read for this slice; cite them only after reading them.

## What the design of this repository contains, and what it does not

Each claim is a test the chapter can point to.

- Contained: a call that skips the UI. Only the draft-mode editor may publish; without a
  session the answer is `UNAUTHENTICATED` and the content is untouched
  (`apps/web/src/preview/publish.test.ts`). Checked by hand against `next dev` with `curl`: a
  form post without the Draft Mode cookie answered `UNAUTHENTICATED`, and with it a path-like id
  answered `INVALID_INPUT`.
- Contained: untrusted input never reaches a handler unvalidated, whatever its shape, getters
  included (`packages/server-functions/src/define-server-function.property.test.ts`).
- Contained: an internal failure never sends its message; the client gets an error id
  (`define-server-function.test.ts`, "INTERNAL"), and the server log keeps its class and stack
  frames, not its message (`redact.test.ts`, `apps/web/src/server-functions/serve.test.ts`).
- Contained: a value that cannot cross the boundary (a function, a class instance) is a type
  error and an `INTERNAL` at run time (`define-server-function.test-d.ts`, `plain-data.test.ts`).
- Contained: no module a client island reaches reads a non-public environment variable
  (`apps/web/src/client-boundary.contract.test.ts`).
- Contained: every endpoint is listed, with its policy, and none is created by an inline
  `'use server'` (`apps/web/src/server-functions/server-functions.contract.test.ts`).
- Contained: model output goes through the same gates (`apps/web/src/ai/propose-block.test.tsx`).
- Not contained: React2Shell itself. The flaw was in the deserialization of the request, which
  React runs before any code of the application, and the advisory says an app may be vulnerable
  even with no Server Function endpoint. Validation, policies and plain answers limit what an
  attacker reaches through the application's own logic (and what a stolen session can do); only
  a patched `next` closes the protocol flaw. The same holds for the denial-of-service and source
  exposure follow-ups.
