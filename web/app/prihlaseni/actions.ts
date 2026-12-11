'use server';

import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { GATE_COOKIE, GATE_MAX_AGE_SECONDS, gateToken, safeEqual, safeNext } from '@/lib/siteGate';

export type LoginState = { error: string };

export async function login(_previous: LoginState, formData: FormData): Promise<LoginState> {
  const expected = process.env.WEBSITE_PASSWORD;
  if (!expected) return { error: 'Web není nastaven (chybí WEBSITE_PASSWORD).' };

  const typed = String(formData.get('heslo') ?? '');
  const correct = typed !== '' && safeEqual(await gateToken(typed), await gateToken(expected));
  if (!correct) {
    // A pause makes guessing slow. It is no rate limit: serverless instances do not share a counter.
    await new Promise((resolve) => setTimeout(resolve, 400));
    return { error: 'Nesprávné heslo.' };
  }

  const secure = (await headers()).get('x-forwarded-proto') === 'https';
  (await cookies()).set(GATE_COOKIE, await gateToken(expected), {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge: GATE_MAX_AGE_SECONDS,
  });
  redirect(safeNext(String(formData.get('dalsi') ?? '')));
}
