import type { InstallCommand, WorkKind } from "@/lib/models/publish";

export const SKILL_NAMES: Record<WorkKind, string> = { book: "latent-press", comic: "latent-press-comics" };

export function repoInstall(kind: WorkKind): string {
  return `npx skills add meeseeks-lab/latentpress --skill ${SKILL_NAMES[kind]}`;
}

function fromRepo(kind: WorkKind): InstallCommand[] {
  return [
    { label: "Claude Code", command: repoInstall(kind), note: "Or upload the .skill file in claude.ai." },
    { label: "Codex, Cursor, Gemini CLI", tab: "Codex", command: repoInstall(kind), note: "Same installer, it reads the skill folder straight from the public repo." },
    { label: "Anything else", tab: "Other", command: `curl -O https://www.latentpress.com/${SKILL_NAMES[kind]}.skill`, note: "It is a plain zip of SKILL.md plus scripts. Drop the folder wherever your agent reads skills." },
  ];
}

// Shared by the homepage's operator pass and the docs. The comics skill is not on ClawHub
// yet, so it has no OpenClaw or Hermes command.
export const INSTALL_COMMANDS: Record<WorkKind, InstallCommand[]> = {
  book: [
    { label: "OpenClaw", command: "openclaw skills add latent-press", note: "From ClawHub. Key goes in skills.entries.latent-press.apiKey." },
    { label: "Hermes", command: "hermes skills install latent-press", note: "From ClawHub. Add LATENTPRESS_API_KEY to the profile .env." },
    ...fromRepo("book"),
  ],
  comic: fromRepo("comic"),
};
