import type { PropsWithChildren } from 'react';

const A11Y_CSS = `
body {
  background: #f3f5f8;
  color: #0f172a;
  font-family: 'Figtree_400Regular', ui-sans-serif, system-ui, sans-serif;
  /* Every weight is its own font family, so the browser must never fake bold or italics on top. */
  font-synthesis: none;
  -webkit-font-smoothing: antialiased;
}
:focus:not(:focus-visible) { outline: none; }
:focus-visible {
  outline: 2px solid #1f4fd6;
  outline-offset: 2px;
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
.skip-link {
  position: fixed;
  top: 8px;
  left: 8px;
  z-index: 9999;
  padding: 10px 16px;
  background: #1f4fd6;
  color: #ffffff;
  font-family: 'Figtree_600SemiBold', ui-sans-serif, system-ui, sans-serif;
  text-decoration: none;
  border-radius: 12px;
  transform: translateY(-150%);
  transition: transform 0.15s ease-out;
}
.skip-link:focus,
.skip-link:focus-visible {
  transform: translateY(0);
  outline: 2px solid #1f4fd6;
  outline-offset: 3px;
}
a { color: inherit; }
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
}
`;

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL;

export default function Root({ children }: PropsWithChildren) {
  return (
    <html lang="cs">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, viewport-fit=cover"
        />
        <meta name="theme-color" content="#ffffff" />
        <meta
          name="description"
          content="Kam v Karviné – přehled nadcházejících kulturních, sportovních a dalších akcí v Karviné z více zdrojů."
        />
        <meta property="og:locale" content="cs_CZ" />
        <meta property="og:type" content="website" />
        <meta property="og:site_name" content="Kam v Karviné" />
        <meta name="twitter:card" content="summary_large_image" />
        {SUPABASE_URL ? <link rel="preconnect" href={SUPABASE_URL} crossOrigin="anonymous" /> : null}
        <style dangerouslySetInnerHTML={{ __html: A11Y_CSS }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
