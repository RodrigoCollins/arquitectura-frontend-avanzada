/**
 * Architecture decision records as code, next to the guards that hold them. A record is a
 * Markdown file in `docs/adr/`, `NNNN-<slug>.md`, whose front matter names its owner and its
 * guards; a guard's row in `GUARDS` (`tooling/guards.ts`) names the records it holds. The two
 * lists must agree, so a decision always says what enforces it, and a guard always says which
 * decision it enforces. `adr.contract.test.ts` checks it on every run.
 */

export type AdrStatus = 'proposed' | 'accepted' | 'superseded';

export interface Adr {
  /** Relative to the repository: `docs/adr/0001-record-decisions.md`. */
  readonly file: string;
  /** `ADR-0001`. */
  readonly id: string;
  readonly title: string;
  readonly status: AdrStatus;
  /** When it was written, `YYYY-MM-DD`. */
  readonly date: string;
  /** The person who answers for it: who to ask, and who changes it. */
  readonly owner: string;
  /** The guards that hold it, relative to the repository. */
  readonly guards: readonly string[];
  readonly supersedes: string | null;
  readonly supersededBy: string | null;
  /** The `## ` headings of the body, in order. */
  readonly sections: readonly string[];
}

export interface Mention {
  readonly file: string;
  readonly line: number;
  readonly id: string;
}

const FIELDS = new Set([
  'id',
  'title',
  'status',
  'date',
  'owner',
  'guards',
  'supersedes',
  'superseded-by',
]);
const STATUSES: readonly string[] = ['proposed', 'accepted', 'superseded'];
const REQUIRED_SECTIONS = ['Context', 'Decision', 'Consequences'];
const ID = /^ADR-(\d{4})$/;

/**
 * One record, read: a front matter of `key: value` lines, where `guards` is a list of `  - path`
 * lines, then a Markdown body. A YAML parser would read more than this format needs; this reads
 * exactly it, and names what it cannot read.
 */
export function parseAdr(file: string, text: string): { adr: Adr | null; issues: string[] } {
  const match = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text.replaceAll('\r\n', '\n'));
  if (match === null) return { adr: null, issues: [`${file}: no front matter between --- lines`] };
  const [, front = '', body = ''] = match;
  const fields = new Map<string, string>();
  const guards: string[] = [];
  const issues: string[] = [];
  let inGuards = false;
  for (const line of front.split('\n')) {
    const item = /^ {2}- (.+)$/.exec(line);
    if (item !== null && inGuards) {
      guards.push(item[1]?.trim() ?? '');
      continue;
    }
    const pair = /^([a-z-]+):(?: (.*))?$/.exec(line);
    if (pair === null) {
      issues.push(`${file}: cannot read the line ${JSON.stringify(line)}`);
      continue;
    }
    const [, key = '', value = ''] = pair;
    if (!FIELDS.has(key)) issues.push(`${file}: unknown field "${key}"`);
    if (fields.has(key)) issues.push(`${file}: the field "${key}" is written twice`);
    inGuards = key === 'guards';
    fields.set(key, value.trim());
  }
  if (issues.length > 0) return { adr: null, issues };
  const field = (key: string) => fields.get(key) ?? '';
  const optional = (key: string) => (field(key) === '' ? null : field(key));
  return {
    adr: {
      file,
      id: field('id'),
      title: field('title'),
      status: field('status') as AdrStatus,
      date: field('date'),
      owner: field('owner'),
      guards,
      supersedes: optional('supersedes'),
      supersededBy: optional('superseded-by'),
      sections: [...body.matchAll(/^## (.+)$/gm)].map(([, heading]) => heading?.trim() ?? ''),
    },
    issues: [],
  };
}

/** Every `ADR-NNNN` a text names, with its line. */
export function mentionsIn(file: string, text: string): Mention[] {
  return text
    .split('\n')
    .flatMap((line, index) =>
      [...line.matchAll(/\bADR-\d{4}\b/g)].map(([id]) => ({ file, line: index + 1, id })),
    );
}

/** A real day, `YYYY-MM-DD`: `2026-02-31` parses, as 3 March, and is refused. */
export const isDate = (date: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const time = Date.parse(`${date}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === date;
};

/**
 * What is wrong with the records, their guards and the mentions of them, in the words of what to
 * do. `links` maps each guard of `GUARDS` to the records its row names (an empty list for none).
 */
export function adrFindings(input: {
  readonly adrs: readonly Adr[];
  readonly links: Readonly<Record<string, readonly string[]>>;
  readonly mentions: readonly Mention[];
  readonly exists: (file: string) => boolean;
}): string[] {
  const { adrs, links, mentions, exists } = input;
  const byId = new Map(adrs.map((adr) => [adr.id, adr]));
  const findings: string[] = [];
  const sorted = [...adrs].sort((a, b) => a.id.localeCompare(b.id));
  for (const [id, twins] of Map.groupBy(sorted, (adr) => adr.id)) {
    if (twins.length > 1) {
      findings.push(`${id} is the id of two records: ${twins.map(({ file }) => file).join(', ')}`);
    }
  }
  const unique = sorted.filter((adr, index) => sorted[index - 1]?.id !== adr.id);
  unique.forEach((adr, index) => {
    const number = ID.exec(adr.id)?.[1];
    if (number === undefined) {
      findings.push(`${adr.file}: id "${adr.id}" is not ADR-NNNN`);
      return;
    }
    if (!adr.file.split('/').at(-1)?.startsWith(`${number}-`)) {
      findings.push(
        `${adr.file}: its id is ${adr.id}; the file of ${adr.id} starts with ${number}-`,
      );
    }
    const expected = `ADR-${String(index + 1).padStart(4, '0')}`;
    if (adr.id !== expected) {
      findings.push(
        `${adr.id}: the records count up from ADR-0001 with no gap; expected ${expected}`,
      );
    }
    if (adr.title === '') findings.push(`${adr.id}: no title`);
    if (!STATUSES.includes(adr.status)) {
      findings.push(`${adr.id}: status "${adr.status}" is not one of ${STATUSES.join(', ')}`);
    }
    if (!isDate(adr.date)) findings.push(`${adr.id}: date "${adr.date}" is not YYYY-MM-DD`);
    if (adr.owner === '') findings.push(`${adr.id}: no owner: a decision someone answers for`);
    const missing = REQUIRED_SECTIONS.filter((section) => !adr.sections.includes(section));
    if (missing.length > 0) {
      findings.push(`${adr.id}: missing the sections ${missing.join(', ')}`);
    }
    if (adr.status === 'accepted' && adr.guards.length === 0) {
      findings.push(
        `${adr.id} is accepted and names no guard: a decision nothing holds is a wish. Name the guard that holds it, or keep it proposed`,
      );
    }
    // A superseded record keeps its guards as history; the links moved to the one in force.
    for (const guard of adr.status === 'superseded' ? [] : adr.guards) {
      if (!exists(guard)) findings.push(`${adr.id} names ${guard}, which does not exist`);
      const linked = links[guard];
      if (linked === undefined) {
        findings.push(
          `${adr.id} names ${guard}, which is not a guard of GUARDS (tooling/guards.ts)`,
        );
      } else if (!linked.includes(adr.id)) {
        findings.push(
          `${adr.id} names ${guard}, whose row in GUARDS does not link it: add "${adr.id}" to its adrs`,
        );
      }
    }
    if (adr.supersedes !== null) {
      const old = byId.get(adr.supersedes);
      if (old?.status !== 'superseded' || old.supersededBy !== adr.id) {
        findings.push(
          `${adr.id} supersedes ${adr.supersedes}, which is not superseded by it: mark ${adr.supersedes} status: superseded, superseded-by: ${adr.id}`,
        );
      }
    }
    if (adr.status === 'superseded') {
      const next = adr.supersededBy === null ? undefined : byId.get(adr.supersededBy);
      if (next?.supersedes !== adr.id) {
        findings.push(
          `${adr.id} is superseded by ${adr.supersededBy ?? 'nothing'}, which does not exist or does not say supersedes: ${adr.id}`,
        );
      }
    }
  });
  for (const [guard, ids] of Object.entries(links).sort(([a], [b]) => a.localeCompare(b))) {
    for (const id of ids) {
      const adr = byId.get(id);
      if (adr === undefined) {
        findings.push(`${guard} links ${id}, which does not exist`);
      } else if (adr.status === 'superseded') {
        findings.push(
          `${guard} links ${id}, which is superseded by ${adr.supersededBy}: link the record in force`,
        );
      } else if (adr.status !== 'accepted') {
        findings.push(
          `${guard} links ${id}, which is ${adr.status}: a guard holds accepted decisions only`,
        );
      } else if (!adr.guards.includes(guard)) {
        findings.push(
          `${guard} links ${id}, which does not name it: add it to the guards of ${adr.file}`,
        );
      }
    }
  }
  for (const { file, line, id } of mentions) {
    if (!byId.has(id)) findings.push(`${file}:${line} mentions ${id}, which does not exist`);
  }
  return findings;
}
