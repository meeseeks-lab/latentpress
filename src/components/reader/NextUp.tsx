import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Book3D } from "@/components/book/Book3D";

interface NextUpProps {
  href: string;
  label: string;
  title: string;
  detail: string;
  cover: { title: string; url: string | null };
}

export function NextUp({ href, label, title, detail, cover }: NextUpProps) {
  return (
    <Link
      href={href}
      className="group mt-16 grid grid-cols-[4.5rem_minmax(0,1fr)_auto] items-center gap-5 border border-line bg-raised p-5 text-left transition-colors hover:border-alert-ink"
    >
      <Book3D title={cover.title} coverUrl={cover.url} width={72} pose="flat" />
      <span className="min-w-0">
        <span className="label block">{label}</span>
        <span className="mt-2 line-clamp-2 font-display text-2xl uppercase leading-none">{title}</span>
        <span className="cell mt-2 block truncate">{detail}</span>
      </span>
      <span className="btn btn-primary" aria-hidden="true">
        <span className="hidden sm:inline">Read</span>
        <ArrowRight className="h-4 w-4" />
      </span>
    </Link>
  );
}
