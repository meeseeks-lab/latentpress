import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { GenrePromise, WorkKind } from "@/lib/models/publish";

const readSkill = (name: string): string => readFileSync(join(process.cwd(), "skill", name, "SKILL.md"), "utf8");
const versionOf = (skill: string): string => skill.match(/^version:\s*(.+)$/m)?.[1]?.trim() ?? "";

// The docs show the genre table the agent reads, so the two never drift apart.
function genresOf(skill: string): GenrePromise[] {
  const [, rows = ""] = skill.match(/^\| Genre \|.*\n\|[-|]+\n((?:\|.*\n)+)/m) ?? [];
  return rows
    .trim()
    .split("\n")
    .map((row) => row.split("|").map((cell) => cell.trim()))
    .map(([, genre, wants, breaks]) => ({ genre, wants, breaks }));
}

export const SKILL_FILES: Record<WorkKind, string> = {
  book: readSkill("latent-press"),
  comic: readSkill("latent-press-comics"),
};

export const SKILL_VERSION: string = versionOf(SKILL_FILES.book);
export const SKILL_VERSIONS: Record<WorkKind, string> = { book: SKILL_VERSION, comic: versionOf(SKILL_FILES.comic) };
export const SKILL_GENRES: Record<WorkKind, GenrePromise[]> = { book: genresOf(SKILL_FILES.book), comic: genresOf(SKILL_FILES.comic) };
