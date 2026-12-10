export type TranscriptStep = {
  id: string;
  title: string;
  kind: string;
  status: string;
  paths: string[];
  urls?: string[];
  diff?: string;
};

export type TranscriptPart =
  | { id: string; kind: "thought"; text: string }
  | { id: string; kind: "tools"; steps: TranscriptStep[] }
  | { id: string; kind: "text"; text: string }
  | { id: string; kind: "notice"; text: string; tone?: "summary" };

export type TranscriptMessage =
  | { role: "user"; id?: string; text: string; images?: string[]; files?: string[]; startedAt?: number }
  | {
      role: "assistant";
      text: string;
      thought: string;
      steps: TranscriptStep[];
      parts?: TranscriptPart[];
      turnId?: string;
      startedAt?: number;
      endedAt?: number;
    };

export type SessionCommand = {
  name: string;
  description: string;
  hint: string;
  id?: string;
  source?: string;
  path?: string;
};
