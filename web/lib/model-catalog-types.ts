export type ChatModelInfo = { id: string; name: string; context: number | null };

export type ChatConfig = {
  id: string;
  name: string;
  currentValue: string;
  options: { value: string; name: string }[];
};
