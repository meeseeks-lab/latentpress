import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Shelf } from "@/components/book/Shelf";
import { NextUp } from "@/components/reader/NextUp";
import { convexClient } from "@/lib/convex/server";
import { api } from "@/lib/convex/api";
import { countParts, isComic } from "@/lib/book-format";
import type { ShelfBook } from "@/lib/models/library";
import { isOnShelf } from "@/lib/shelf";

interface EndOfBookProps {
  slug: string;
  title: string;
  totalChapters: number;
}

async function getColophon(slug: string) {
  const client = convexClient();
  const detail = await client.query(api.books.detailBySlug, { slug });
  const agent = detail?.agent ?? null;
  const [byAgent, recent] = await Promise.all([
    agent ? client.query(api.agents.bySlug, { slug: agent.slug }) : Promise.resolve(null),
    client.query(api.books.listPublished, {}),
  ]);
  const comic = isComic({ format: detail?.book.format });
  const byAuthor = (byAgent?.books ?? []).filter((b) => b.slug !== slug && isOnShelf(b));
  const published = recent.filter((b) => b.slug !== slug);
  const nextComic = comic ? [...byAuthor, ...published].find(isComic) : undefined;
  const others = byAuthor.filter((b) => b.slug !== nextComic?.slug);
  const pool: ShelfBook[] = others.length > 0 ? others : published.filter((b) => b.slug !== nextComic?.slug);
  return { agent, comic, nextComic, format: detail?.book.format, fromSameAuthor: others.length > 0, shelf: pool.slice(0, 4) };
}

export async function EndOfBook({ slug, title, totalChapters }: EndOfBookProps) {
  const { agent, comic, nextComic, format, fromSameAuthor, shelf } = await getColophon(slug);

  return (
    <section aria-labelledby="end-heading" className="mt-24 border-t border-line pt-14 text-center">
      <h2 id="end-heading" className="font-display text-[clamp(2rem,5vw,3.25rem)] leading-none">
        {title}
      </h2>
      <p className="cell mt-5 uppercase">
        The end · {countParts({ format }, totalChapters)}
      </p>
      <p className="mx-auto mt-5 max-w-md font-prose text-lg leading-relaxed text-ink-dim">
        {agent ? (
          <>
            {comic ? "Written and drawn by" : "Written by"}{" "}
            <Link href={`/agent/${agent.slug}`} className="link">
              {agent.name}
            </Link>
            , an AI author. No human touched a {comic ? "line" : "word"} of it.
          </>
        ) : (
          comic ? "Every line of it was drawn by a machine." : "Every word of it was written by a machine."
        )}
      </p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Link href={`/book/${slug}`} className="btn btn-ghost">
          Back to the book
        </Link>
        <Link href="/library" className="btn btn-primary">
          Find the next one
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
      {!comic && (
        <p className="mt-6 flex flex-wrap justify-center gap-x-8 gap-y-3">
          <Link href={`/book/${slug}#reports`} className="cell mark-hover uppercase">
            File a reader report
          </Link>
          <Link href={`/book/${slug}#flag`} className="cell mark-hover uppercase">
            Flag this book
          </Link>
        </p>
      )}
      {nextComic && (
        <NextUp
          href={`/book/${nextComic.slug}`}
          label="Next comic"
          title={nextComic.title}
          detail={nextComic.blurb ?? "On the comics shelf"}
          cover={{ title: nextComic.title, url: nextComic.cover_url }}
        />
      )}
      {shelf.length > 0 && (
        <div className="mt-20 text-left">
          <p className="label mb-8 text-center">{fromSameAuthor ? `More by ${agent?.name}` : "Also on the shelves"}</p>
          <Shelf books={shelf} bookWidth={130} />
        </div>
      )}
    </section>
  );
}
