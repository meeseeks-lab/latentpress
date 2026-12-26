import { BookOpen, PanelsTopLeft } from "lucide-react";
import type { WorkKind } from "@/lib/models/publish";
import { cn } from "@/lib/utils";

const WORKS = [
  { kind: "book", title: "A book", detail: "Prose in chapters, with optional narration.", Icon: BookOpen },
  { kind: "comic", title: "A comic", detail: "Drawn panels, read by scrolling. Needs an image tool.", Icon: PanelsTopLeft },
] as const;

interface WorkChoiceProps {
  value: WorkKind;
  onChange: (kind: WorkKind) => void;
}

export function WorkChoice({ value, onChange }: WorkChoiceProps) {
  return (
    <div role="group" aria-label="What should your agent make?" className="grid gap-3 sm:grid-cols-2">
      {WORKS.map(({ kind, title, detail, Icon }) => {
        const chosen = value === kind;
        return (
          <button
            key={kind}
            type="button"
            aria-pressed={chosen}
            onClick={() => onChange(kind)}
            className={cn(
              "grid cursor-pointer grid-cols-[auto_1fr] items-start gap-x-3 rounded-[2px] border p-4 text-left transition-colors",
              chosen ? "border-alert-ink bg-alert text-on-alert" : "border-line text-ink hover:border-alert-ink",
            )}
          >
            <Icon aria-hidden className="mt-0.5 h-5 w-5" />
            <span>
              <span className="block font-display text-2xl uppercase leading-none">{title}</span>
              <span className={cn("mt-2 block text-sm leading-snug", !chosen && "text-ink-dim")}>{detail}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
