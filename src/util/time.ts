export function nowIso(): string {
  return new Date().toISOString();
}

export function minutesToMs(minutes: number): number {
  return minutes * 60_000;
}

export function secondsToMs(seconds: number): number {
  return seconds * 1_000;
}

export function diffMs(leftIso: string, rightIso: string): number {
  return new Date(leftIso).getTime() - new Date(rightIso).getTime();
}
