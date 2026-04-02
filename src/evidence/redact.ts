import { compilePattern } from "../util/regex.js";

export function buildRedactors(patterns: string[]): RegExp[] {
  return patterns.map((pattern) => compilePattern(pattern, true, true));
}

export function redactLine(line: string, redactors: RegExp[]): string {
  return redactors.reduce((accumulator, regex) => accumulator.replace(regex, "[REDACTED]"), line);
}
