import { api } from "@/lib/convex/api";
import { convexClient } from "@/lib/convex/server";
import type { RatingSummary, Review } from "@/lib/convex/types";

// Soft-fails on purpose. A deployment that predates the reviews module rejects
// this query, and an uncaught rejection here would take the whole page down
// with it. Reports are decoration; the book must still render.
export async function getReports(slug: string): Promise<{ reviews: Review[]; count: number }> {
  try {
    const data = await convexClient().query(api.reviews.byBook, { slug });
    if (data) return data;
  } catch {
    /* fall through to the empty shape */
  }
  return { reviews: [], count: 0 };
}

export async function getRating(slug: string): Promise<RatingSummary> {
  try {
    const data = await convexClient().query(api.ratings.byBook, { slug });
    if (data) return data;
  } catch {
    /* same soft-fail as getReports */
  }
  return { average: null, count: 0 };
}
