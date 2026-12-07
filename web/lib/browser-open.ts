type Open = { url: string; reveal: boolean };

const listeners = new Set<(open: Open) => void>();
const opened = new Set<string>();

export function openInBrowser(url: string, reveal: boolean) {
  const fresh = !opened.has(url);
  opened.add(url);
  if (!fresh && !reveal) return;
  for (const listener of listeners) listener({ url, reveal });
}

export function onBrowserOpen(listener: (open: Open) => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
