export type TranscriptStep = {
  id: string;
  title: string;
  kind: string;
  status: string;
  paths: string[];
  urls?: string[];
};

export type TranscriptMessage =
  | { role: "user"; text: string }
  | { role: "assistant"; text: string; thought: string; steps: TranscriptStep[] };

export type SessionCommand = {
  name: string;
  description: string;
  hint: string;
  id?: string;
  source?: string;
  path?: string;
};
