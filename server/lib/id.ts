import { createHash } from 'crypto';

export function makeEventId(parts: string[]): string {
  return createHash('sha256').update(parts.join('|')).digest('hex').slice(0, 20);
}
