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
  | { id: string; kind: "text"; text: string };

export type TranscriptMessage =
  | { role: "user"; text: string }
  | {
      role: "assistant";
      text: string;
      thought: string;
      steps: TranscriptStep[];
      parts?: TranscriptPart[];
      turnId?: string;
    };

export type SessionCommand = {
  name: string;
  description: string;
  hint: string;
  id?: string;
  source?: string;
  path?: string;
};
