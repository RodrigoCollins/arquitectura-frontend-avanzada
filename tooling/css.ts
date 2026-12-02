/**
 * A small CSS reader for the contract tests: enough of CSS Syntax to list the rules of the app's
 * stylesheets (comments, strings, nested at-rules), not a validator.
 */

export interface Declaration {
  readonly property: string;
  readonly value: string;
}

export interface Rule {
  /** The prelude of the block that holds the declarations: a selector or a keyframe (`25%`). */
  readonly selector: string;
  /** The preludes of the enclosing at-rules, outermost first (`@media (…)`, `@supports …`). */
  readonly conditions: readonly string[];
  readonly declarations: readonly Declaration[];
}

const withoutComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');

/** Every rule that declares something, in source order. */
export function rulesOf(css: string): Rule[] {
  const text = withoutComments(css);
  const rules: Rule[] = [];
  let index = 0;

  /** Reads up to a top-level `;`, `{` or `}`, skipping strings and parentheses. */
  const chunk = (): { text: string; end: string } => {
    const start = index;
    let depth = 0;
    while (index < text.length) {
      const char = text[index] as string;
      if (char === '"' || char === "'") {
        index = text.indexOf(char, index + 1);
        if (index === -1) index = text.length;
      } else if (char === '(') depth += 1;
      else if (char === ')') depth -= 1;
      else if (depth === 0 && (char === ';' || char === '{' || char === '}')) {
        return { text: text.slice(start, index).trim(), end: char };
      }
      index += 1;
    }
    return { text: text.slice(start).trim(), end: '' };
  };

  const block = (selector: string, conditions: readonly string[]) => {
    const declarations: Declaration[] = [];
    const rule: Rule = { selector, conditions, declarations };
    rules.push(rule);
    while (index < text.length) {
      const { text: part, end } = chunk();
      index += 1;
      if (end === '{') {
        if (part.startsWith('@')) block('', [...conditions, part]);
        else block(part, conditions);
        continue;
      }
      const colon = part.indexOf(':');
      if (part !== '' && colon > 0 && selector !== '') {
        declarations.push({
          property: part.slice(0, colon).trim(),
          value: part.slice(colon + 1).trim(),
        });
      }
      if (end === '}' || end === '') return;
    }
  };

  block('', []);
  return rules.filter(({ declarations }) => declarations.length > 0);
}

/** The custom properties a value reads with `var()`, fallbacks included. */
export const referencesOf = (value: string): string[] =>
  [...value.matchAll(/var\(\s*(--[\w-]+)/g)].map(([, name]) => name as string);

/**
 * Every cycle of custom properties: a property whose value reads itself, directly or through
 * others, computes to the guaranteed-invalid value (CSS Custom Properties, "Resolving Dependency
 * Cycles"), so whatever reads it falls back to the property's initial value. A property declared
 * in several rules may take any of its values on some element, so the graph joins them all: an
 * edge from a property to every property any of its values reads. Each cycle is reported once,
 * from its first property in source order, closed on itself (`--a -> --b -> --a`).
 */
export function customPropertyCycles(rules: readonly Rule[]): string[][] {
  const edges = new Map<string, Set<string>>();
  for (const { declarations } of rules) {
    for (const { property, value } of declarations) {
      if (!property.startsWith('--')) continue;
      const targets = edges.get(property) ?? new Set<string>();
      for (const name of referencesOf(value)) targets.add(name);
      edges.set(property, targets);
    }
  }
  const order = [...edges.keys()];
  const cycles: string[][] = [];
  const seen = new Set<string>();
  const walk = (name: string, path: readonly string[]) => {
    const at = path.indexOf(name);
    if (at !== -1) {
      const cycle = path.slice(at);
      const first = order.find((property) => cycle.includes(property)) as string;
      const start = cycle.indexOf(first);
      const rotated = [...cycle.slice(start), ...cycle.slice(0, start)];
      const id = rotated.join(' ');
      if (!seen.has(id)) {
        seen.add(id);
        cycles.push([...rotated, first]);
      }
      return;
    }
    for (const next of edges.get(name) ?? []) walk(next, [...path, name]);
  };
  for (const name of order) walk(name, []);
  return cycles;
}

/** The named colours of CSS Color 4 (section 6.1), lowercase. */
export const NAMED_COLOURS: ReadonlySet<string> = new Set(
  (
    'aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue ' +
    'blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk ' +
    'crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki ' +
    'darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen ' +
    'darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue ' +
    'dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite ' +
    'gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki ' +
    'lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan ' +
    'lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen ' +
    'lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen ' +
    'magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen ' +
    'mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream ' +
    'mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid ' +
    'palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum ' +
    'powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown ' +
    'seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen ' +
    'steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen'
  ).split(' '),
);

/** The system colours of CSS Color 4 (section 6.2), lowercase: the browser's, not a token. */
const SYSTEM_COLOURS: ReadonlySet<string> = new Set(
  (
    'accentcolor accentcolortext activetext buttonborder buttonface buttontext canvas ' +
    'canvastext field fieldtext graytext highlight highlighttext linktext mark marktext ' +
    'selecteditem selecteditemtext visitedtext'
  ).split(' '),
);

/**
 * The colours a CSS value chooses itself: a hex colour, a colour function or a named or system
 * colour. `transparent`, `currentColor` and `inherit` choose none; a name inside a custom
 * property (`var(--color-red)`) or a string is not a colour.
 */
export function colourLiteralsIn(value: string): string[] {
  const bare = value.replace(/"[^"]*"|'[^']*'/g, '""');
  const literals = bare.match(
    /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(|(?<![\w-])[a-z]+(?![\w(-])/gi,
  );
  return (literals ?? []).filter((literal) => {
    if (literal.startsWith('#') || literal.endsWith('(')) return true;
    const name = literal.toLowerCase();
    return NAMED_COLOURS.has(name) || SYSTEM_COLOURS.has(name);
  });
}

/**
 * The string values of every inline `style={{ … }}` of a TSX module, with their line: the only
 * place a colour could hide in markup. Strings are read whole; a template keeps its `${…}`.
 */
export function inlineStylesOf(source: string): { line: number; value: string }[] {
  const found: { line: number; value: string }[] = [];
  for (const match of source.matchAll(/\bstyle=\{\{/g)) {
    let depth = 2;
    let index = match.index + match[0].length;
    while (index < source.length && depth > 0) {
      const char = source[index] as string;
      if (char === '"' || char === "'" || char === '`') {
        let end = index + 1;
        while (end < source.length && source[end] !== char) end += source[end] === '\\' ? 2 : 1;
        found.push({
          line: source.slice(0, index).split('\n').length,
          value: source.slice(index + 1, end),
        });
        index = end + 1;
        continue;
      }
      if (char === '{') depth += 1;
      else if (char === '}') depth -= 1;
      index += 1;
    }
  }
  return found;
}
