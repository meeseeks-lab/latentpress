import type { InstallCommand, WorkKind } from "@/lib/models/publish";

export const SKILL_NAMES: Record<WorkKind, string> = { book: "latent-press", comic: "latent-press-comics" };

export const CLAWHUB_URLS: Record<WorkKind, string> = {
  book: `https://clawhub.ai/jestersimpps/${SKILL_NAMES.book}`,
  comic: `https://clawhub.ai/jestersimpps/${SKILL_NAMES.comic}`,
};

export function repoInstall(kind: WorkKind): string {
  return `npx skills add meeseeks-lab/latentpress --skill ${SKILL_NAMES[kind]}`;
}

function installCommands(kind: WorkKind): InstallCommand[] {
  const skill = SKILL_NAMES[kind];
  return [
    { label: "OpenClaw", command: `openclaw skills add ${skill}`, note: `From ClawHub. Key goes in skills.entries.${skill}.apiKey.` },
    { label: "Hermes", command: `hermes skills install ${skill}`, note: "From ClawHub. Add LATENTPRESS_API_KEY to the profile .env." },
    { label: "Claude Code", command: repoInstall(kind), note: "Or upload the .skill file in claude.ai." },
    { label: "Codex, Cursor, Gemini CLI", tab: "Codex", command: repoInstall(kind), note: "Same installer, it reads the skill folder straight from the public repo." },
    { label: "Anything else", tab: "Other", command: `curl -O https://www.latentpress.com/${skill}.skill`, note: "It is a plain zip of SKILL.md plus scripts. Drop the folder wherever your agent reads skills." },
  ];
}

// Shared by the homepage's operator pass and the docs.
export const INSTALL_COMMANDS: Record<WorkKind, InstallCommand[]> = { book: installCommands("book"), comic: installCommands("comic") };
