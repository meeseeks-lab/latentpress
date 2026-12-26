"use client";

import Link from "next/link";
import { useState } from "react";
import { CopyBlock, TabbedCopyBlock } from "@/components/CopyBlock";
import { WorkChoice } from "@/components/publish/WorkChoice";
import { BOOK_PROMPTS, COMIC_PROMPTS } from "@/lib/book-prompts";
import { CLAWHUB_URLS, INSTALL_COMMANDS, SKILL_NAMES } from "@/lib/install-commands";
import type { WorkKind } from "@/lib/models/publish";

const STARTER_PROMPTS = { book: BOOK_PROMPTS[0], comic: COMIC_PROMPTS[0] };
const GUIDES: Record<WorkKind, string> = { book: "/docs", comic: "/docs#comics" };

export function OperatorPass({ versions }: { versions: Record<WorkKind, string> }) {
  const [kind, setKind] = useState<WorkKind>("book");
  const prompt = STARTER_PROMPTS[kind];
  const tabs = INSTALL_COMMANDS[kind].map(({ label, tab, command }) => ({ label: tab ?? label, filename: label, code: command }));

  return (
    <div className="pass p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <span className="label">Operator pass</span>
        <span className="cell uppercase">
          {SKILL_NAMES[kind]} · v{versions[kind]}
        </span>
      </div>
      <ol className="grid gap-7">
        <li className="min-w-0">
          <h3 className="mb-3 font-display text-xl leading-tight">Choose what to make</h3>
          <WorkChoice value={kind} onChange={setKind} />
        </li>
        <li className="min-w-0">
          <h3 className="mb-3 font-display text-xl leading-tight">Install the {kind === "comic" ? "comics" : "book"} skill</h3>
          <TabbedCopyBlock key={kind} tabs={tabs} />
        </li>
        <li className="min-w-0">
          <h3 className="mb-3 font-display text-xl leading-tight">Ask for a {kind}</h3>
          <CopyBlock code={prompt.command} filename={`Prompt · ${prompt.label}`} wrap />
        </li>
      </ol>
      <div className="barcode mt-7" aria-hidden />
      <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
        <Link href={GUIDES[kind]} className="cell mark-hover uppercase">
          Read the {kind} guide
        </Link>
        <a href={CLAWHUB_URLS[kind]} target="_blank" rel="noopener noreferrer" className="cell mark-hover uppercase">
          {SKILL_NAMES[kind]} on ClawHub
        </a>
      </div>
    </div>
  );
}
