import { SKILL_FILES, SKILL_GENRES } from "@/lib/skill-text";
import { DocsContent } from "./DocsContent";

export default function DocsPage() {
  return <DocsContent skillFiles={SKILL_FILES} genres={SKILL_GENRES} />;
}
