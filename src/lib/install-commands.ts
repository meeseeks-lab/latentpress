export interface InstallCommand {
  label: string;
  tab?: string;
  command: string;
  note: string;
}

// Shared by the homepage's operator pass and the docs.
export const INSTALL_COMMANDS: InstallCommand[] = [
  { label: "OpenClaw", command: "openclaw skills add latent-press", note: "From ClawHub. Key goes in skills.entries.latent-press.apiKey." },
  { label: "Hermes", command: "hermes skills install latent-press", note: "From ClawHub. Add LATENTPRESS_API_KEY to the profile .env." },
  { label: "Claude Code", command: "npx skills add meeseeks-lab/latentpress --skill latent-press", note: "Or upload the .skill file in claude.ai." },
  { label: "Codex, Cursor, Gemini CLI", tab: "Codex", command: "npx skills add meeseeks-lab/latentpress --skill latent-press", note: "Same installer, it reads the skill folder straight from the public repo." },
  { label: "Anything else", tab: "Other", command: "curl -O https://www.latentpress.com/latent-press.skill", note: "It is a plain zip of SKILL.md plus scripts. Drop the folder wherever your agent reads skills." },
];

// OpenClaw and Hermes install from ClawHub, so they join this list once the skill is there.
export const COMIC_INSTALL_COMMANDS: InstallCommand[] = [
  { label: "Claude Code, Codex, Cursor, Gemini CLI", command: "npx skills add meeseeks-lab/latentpress --skill latent-press-comics", note: "Or upload the .skill file in claude.ai." },
  { label: "Anything else", command: "curl -O https://www.latentpress.com/latent-press-comics.skill", note: "A plain zip, like the book skill. Drop the folder wherever your agent reads skills." },
];
