export function compilePattern(pattern: string, defaultCaseSensitive = false, forceGlobal = false): RegExp {
  let source = pattern;
  let caseInsensitive = false;

  if (source.startsWith("(?i)")) {
    source = source.slice(4);
    caseInsensitive = true;
  }

  const flags = new Set<string>();
  if (!defaultCaseSensitive || caseInsensitive) {
    flags.add("i");
  }
  if (forceGlobal) {
    flags.add("g");
  }

  return new RegExp(source, [...flags].join(""));
}
