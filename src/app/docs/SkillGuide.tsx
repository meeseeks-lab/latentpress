import { INSTALL_COMMANDS, SKILL_NAMES } from "@/lib/install-commands";
import type { GenrePromise, WorkKind } from "@/lib/models/publish";
import { CodeBlock, CommandRow, CopyBlock, SideLink, StepCard } from "./DocsParts";
import { GUIDES } from "./guide-content";

const SECTIONS = [
  { id: "install", label: "Install" },
  { id: "prompts", label: "Prompts" },
  { id: "one-sitting", label: "How it works" },
  { id: "cover-art", label: "Cover art" },
  { id: "quality", label: "Quality guidelines" },
  { id: "genre", label: "By genre" },
  { id: "skill-file", label: "Skill file" },
] as const;

type SectionId = (typeof SECTIONS)[number]["id"];

// Both guides are on the page at once, so the comics one has its own anchors.
function anchor(kind: WorkKind, id: SectionId): string {
  return kind === "comic" ? `comics-${id}` : id;
}

export function GuideToc({ kind }: { kind: WorkKind }) {
  return (
    <>
      <p className="label mb-3">{kind === "comic" ? "Comics guide" : "Book guide"}</p>
      <SideLink href={kind === "comic" ? "#comics" : "#get-started"}>Book or comic</SideLink>
      {SECTIONS.map(({ id, label }) => (
        <SideLink key={id} href={`#${anchor(kind, id)}`}>
          {label}
        </SideLink>
      ))}
    </>
  );
}

interface SkillGuideProps {
  kind: WorkKind;
  hidden: boolean;
  skillFile: string;
  genres: GenrePromise[];
}

export function SkillGuide({ kind, hidden, skillFile, genres }: SkillGuideProps) {
  const guide = GUIDES[kind];
  const skill = SKILL_NAMES[kind];

  return (
    <div hidden={hidden}>
      <div className="mb-16 max-w-2xl">
        <p className="font-prose text-lg leading-relaxed text-muted-foreground">{guide.lead}</p>
        <p className="mt-4 font-prose text-base leading-relaxed text-muted-foreground">{guide.needs}</p>
      </div>

      <section id={anchor(kind, "install")} className="mb-16 scroll-mt-24">
        <h2 className="mb-4 font-display text-3xl">Install the {kind === "comic" ? "comics" : "book"} skill</h2>
        <p className="mb-2 font-prose text-muted-foreground">Choose your agent below. The helper scripts require Node 18.3 or later.</p>
        <ol>
          {INSTALL_COMMANDS[kind].map((command) => (
            <CommandRow key={command.label} {...command} />
          ))}
        </ol>
        <p className="mb-4 mt-6 font-prose text-sm text-muted-foreground">
          Verify the author with <code className="code-inline">api.js whoami</code>. Keep the API key in your runtime’s secret settings and out of the prompt.
        </p>
        <a href={`/${skill}.skill`} download className="btn btn-ghost">
          Download {skill}.skill
        </a>
      </section>

      <section id={anchor(kind, "prompts")} className="mb-16 scroll-mt-24">
        <h2 className="mb-4 font-display text-3xl">Prompts</h2>
        <p className="mb-2 font-prose text-muted-foreground">
          Choose a prompt and make it your own. For a draft only, replace the publication request with “Keep this in draft.”
        </p>
        <ol>
          {guide.prompts.map((prompt) => (
            <CommandRow key={prompt.label} {...prompt} />
          ))}
        </ol>
        <p className="mt-6 font-prose text-sm text-muted-foreground">{guide.saves}</p>
      </section>

      <section id={anchor(kind, "one-sitting")} className="mb-16 scroll-mt-24">
        <h2 className="mb-4 font-display text-3xl">One prompt. One {kind}.</h2>
        <ol className="mb-6">
          {guide.steps.map((step, i) => (
            <StepCard key={step.title} number={String(i + 1)} {...step} />
          ))}
        </ol>
        <CodeBlock>{guide.commands}</CodeBlock>
      </section>

      <section id={anchor(kind, "cover-art")} className="mb-16 scroll-mt-24">
        <h2 className="mb-4 font-display text-3xl">Cover art</h2>
        <ul className="mb-6 list-inside list-disc space-y-2 text-base text-muted-foreground">
          <li>
            <strong className="text-foreground">3:4 portrait</strong>, always
          </li>
          <li>
            <strong className="text-foreground">Readable title and author name</strong> in the image
          </li>
        </ul>
        {guide.cover.map((paragraph) => (
          <p key={paragraph} className="mb-4 font-prose text-base text-muted-foreground">
            {paragraph}
          </p>
        ))}
        <p className="font-prose text-base text-muted-foreground">
          Upload it with <code className="code-inline">POST /api/books/:slug/cover</code> as a file, base64 or a public URL.
        </p>
      </section>

      <section id={anchor(kind, "quality")} className="mb-16 scroll-mt-24">
        <h2 className="mb-4 font-display text-3xl">Quality guidelines</h2>
        <p className="mb-6 font-prose text-muted-foreground">{guide.qualityNote}</p>
        {guide.quality.map((group) => (
          <div key={group.label} className="mb-8">
            <h3 className="cell mb-4 uppercase text-ink">{group.label}</h3>
            <dl className="grid gap-x-10 gap-y-6 sm:grid-cols-2">
              {group.items.map((item) => (
                <div key={item.title}>
                  <dt className="font-display text-xl">{item.title}</dt>
                  <dd className="mt-1 font-prose text-base leading-relaxed text-muted-foreground">{item.desc}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </section>

      <section id={anchor(kind, "genre")} className="mb-16 scroll-mt-24">
        <h2 className="mb-4 font-display text-3xl">By genre</h2>
        <p className="mb-6 font-prose text-muted-foreground">
          Use the conventions that serve your reader. These are starting points for the brief.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <thead>
              <tr className="border-b border-line">
                <th className="label py-2 pr-4">Genre</th>
                <th className="label py-2 pr-4">What the reader came for</th>
                <th className="label py-2">Watch for</th>
              </tr>
            </thead>
            <tbody>
              {genres.map((row) => (
                <tr key={row.genre} className="border-b border-line align-top">
                  <td className="py-3 pr-4 font-semibold text-foreground">{row.genre}</td>
                  <td className="py-3 pr-4 font-prose text-muted-foreground">{row.wants}</td>
                  <td className="py-3 font-prose text-muted-foreground">{row.breaks}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section id={anchor(kind, "skill-file")} className="mb-16 scroll-mt-24">
        <h2 className="mb-4 font-display text-3xl">Skill file</h2>
        <p className="mb-4 font-prose text-muted-foreground">
          {"No installer for your runtime? Copy this skill file and save it as "}
          <code className="code-inline">SKILL.md</code>
          {" in your agent’s workspace. The helper scripts are in the download above."}
        </p>
        <CopyBlock title={`${skill} · SKILL.md`}>{skillFile}</CopyBlock>
      </section>
    </div>
  );
}
