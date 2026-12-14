import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { safeNext, gateIsOff } from '@/lib/siteGate';
import LoginForm from './LoginForm';

export const metadata: Metadata = { title: 'Přihlášení – karvina.dev', robots: { index: false, follow: false } };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ dalsi?: string }> }) {
  if (gateIsOff()) redirect('/');
  const { dalsi } = await searchParams;
  return <LoginForm next={safeNext(dalsi)} configured={Boolean(process.env.WEBSITE_PASSWORD)} />;
}
