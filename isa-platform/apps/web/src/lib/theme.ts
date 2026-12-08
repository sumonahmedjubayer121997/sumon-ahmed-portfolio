import { useCallback, useState } from 'react';

export type ThemeMode = 'light' | 'dark' | 'system';

function read(): ThemeMode {
  try {
    const v = localStorage.getItem('theme');
    return v === 'light' || v === 'dark' ? v : 'system';
  } catch {
    return 'system';
  }
}

/** The same rule as the inline script in index.html, which runs before the first paint. */
export function applyTheme(mode: ThemeMode) {
  const dark = mode === 'dark' || (mode === 'system' && window.matchMedia?.('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  try {
    localStorage.setItem('theme', mode);
  } catch {
    // storage unavailable (private mode): the choice lasts for this page only
  }
}

export function useTheme() {
  const [mode, setMode] = useState<ThemeMode>(read);
  const set = useCallback((m: ThemeMode) => {
    applyTheme(m);
    setMode(m);
  }, []);
  return [mode, set] as const;
}
