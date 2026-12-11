import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { safeNext, siteIsPublic } from '@/lib/siteGate';
import LoginForm from './LoginForm';

export const metadata: Metadata = { title: 'Přihlášení – Kam v Karviné' };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ dalsi?: string }> }) {
  if (siteIsPublic()) redirect('/');
  const { dalsi } = await searchParams;
  return <LoginForm next={safeNext(dalsi)} configured={Boolean(process.env.WEBSITE_PASSWORD)} />;
}
