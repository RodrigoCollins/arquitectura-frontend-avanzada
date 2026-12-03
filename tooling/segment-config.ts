import { parseAst } from 'rolldown/parseAst';

type Node = { readonly type?: unknown; readonly [key: string]: unknown };

/** A literal value of route segment config: a string, a boolean, a number; null for any other. */
function literalValueOf(node: Node | null | undefined): string | boolean | number | null {
  if (node?.type === 'TSAsExpression' || node?.type === 'TSSatisfiesExpression') {
    return literalValueOf(node['expression'] as Node);
  }
  if (node?.type === 'Literal') {
    const { value } = node;
    return typeof value === 'string' || typeof value === 'boolean' || typeof value === 'number'
      ? value
      : null;
  }
  const quasis = node?.['quasis'];
  if (node?.type === 'TemplateLiteral' && Array.isArray(quasis) && quasis.length === 1) {
    const cooked = (quasis[0] as { value?: { cooked?: unknown } }).value?.cooked;
    return typeof cooked === 'string' ? cooked : null;
  }
  return null;
}

/**
 * The route segment config a page or layout exports (`export const ensureStatic = 'navigation'`),
 * read from its syntax tree: each exported `const` with its literal value, or null when the value
 * is not a literal (a reviewer, and Next.js, need to read it from the source).
 */
export function segmentConfigOf(
  source: string,
  file: string,
): Record<string, string | boolean | number | null> {
  const program = parseAst(source, {
    lang: /x$/.test(file) ? 'tsx' : 'ts',
    sourceType: 'module',
  }) as unknown as Node;
  const config: Record<string, string | boolean | number | null> = {};
  for (const statement of program['body'] as Node[]) {
    const declaration = statement['declaration'] as Node | null | undefined;
    if (
      statement.type !== 'ExportNamedDeclaration' ||
      declaration?.type !== 'VariableDeclaration'
    ) {
      continue;
    }
    for (const declarator of declaration['declarations'] as Node[]) {
      const id = declarator['id'] as Node;
      if (id.type === 'Identifier')
        config[String(id['name'])] = literalValueOf(declarator['init'] as Node);
    }
  }
  return config;
}
