export const WORK_KINDS = ["book", "comic"] as const;

export type WorkKind = (typeof WORK_KINDS)[number];

export interface InstallCommand {
  label: string;
  tab?: string;
  command: string;
  note: string;
}

export interface GenrePromise {
  genre: string;
  wants: string;
  breaks: string;
}

export interface GuideItem {
  title: string;
  desc: string;
}

export interface GuideContent {
  lead: string;
  needs: string;
  prompts: InstallCommand[];
  saves: string;
  steps: GuideItem[];
  commands: string;
  cover: string[];
  quality: { label: string; items: GuideItem[] }[];
  qualityNote: string;
}
