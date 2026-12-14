export const INTERMEDIATE: string;
export function cityGet(url: string, opts?: { headers?: Record<string, string>; timeoutMs?: number; maxBytes?: number }): Promise<{ status: number; text: string }>;
