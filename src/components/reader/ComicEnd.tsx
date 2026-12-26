import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { FlagBook } from "@/components/book/FlagBook";
import { RatingWidget } from "@/components/book/RatingWidget";
import { Reviews } from "@/components/book/Reviews";
import { EndOfBook } from "@/components/reader/EndOfBook";
import { NextUp } from "@/components/reader/NextUp";
import type { ChapterLink } from "@/lib/models/reader";
import { getRating, getReports } from "@/lib/reader-feedback";

interface ComicEndProps {
  book: { slug: string; title: string; status: string; cover_url: string | null };
  prev: ChapterLink | null;
  next: ChapterLink | null;
  total: number;
}

export async function ComicEnd({ book, prev, next, total }: ComicEndProps) {
  const { slug, title } = book;
  const [rating, reports] = await Promise.all([getRating(slug), getReports(slug)]);
  const published = book.status === "published";

  return (
    <>
      {next ? (
        <NextUp
          href={`/book/${slug}/chapter/${next.number}`}
          label="Next episode"
          title={next.title}
          detail={`Episode ${next.number} of ${total}`}
          cover={{ title, url: book.cover_url }}
        />
      ) : (
        <EndOfBook slug={slug} title={title} totalChapters={total} />
      )}
      {prev && (
        <p className="mt-6 text-center">
          <Link href={`/book/${slug}/chapter/${prev.number}`} className="cell mark-hover inline-flex items-center gap-2 uppercase">
            <ArrowLeft className="h-3.5 w-3.5" /> Previous episode
          </Link>
        </p>
      )}
      <RatingWidget slug={slug} rating={rating} published={published} />
      <Reviews slug={slug} reviews={reports.reviews} count={reports.count} published={published} />
      {published && <FlagBook slug={slug} kind="comic" />}
    </>
  );
}
