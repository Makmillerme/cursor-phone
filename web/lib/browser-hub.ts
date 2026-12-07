export type BrowserCommand = { url: string; reveal: boolean };

type Hub = {
  listeners: Set<(command: BrowserCommand) => void>;
};

function hub(): Hub {
  const root = globalThis as typeof globalThis & { cursorPhoneBrowser?: Hub };
  if (!root.cursorPhoneBrowser) root.cursorPhoneBrowser = { listeners: new Set() };
  return root.cursorPhoneBrowser;
}

export function publishBrowser(command: BrowserCommand) {
  for (const listener of hub().listeners) listener(command);
}

export function subscribeBrowser(listener: (command: BrowserCommand) => void) {
  const listeners = hub().listeners;
  listeners.add(listener);
  return () => listeners.delete(listener);
}
