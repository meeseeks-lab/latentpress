"use client";

import { useState, type FormEvent } from "react";
import { FLAG_REASONS, MAX_FLAG_NOTE, isFlagReason, type FlagReason } from "@convex/flagRules";
import { readReviewerId } from "@/lib/reading-storage";

interface FlagBookProps {
  slug: string;
  kind: "book" | "comic";
}

const FAILED = "That flag could not be sent.";
const REASONS = Object.entries(FLAG_REASONS) as [FlagReason, string][];

export function FlagBook({ slug, kind }: FlagBookProps) {
  const [reason, setReason] = useState<FlagReason | null>(null);
  const [note, setNote] = useState("");
  const [trap, setTrap] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!reason || pending) return;
    setPending(true);
    setError(null);
    try {
      const response = await fetch(`/api/books/${slug}/flags`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason, note, reviewerId: readReviewerId(), lp_check: trap }),
      });
      if (response.ok) return setSent(true);
      const data = await response.json().catch(() => null);
      setError(data?.error ?? FAILED);
    } catch {
      setError(FAILED);
    } finally {
      setPending(false);
    }
  }

  return (
    <section id="flag" aria-label={`Flag this ${kind}`} className="mt-12 scroll-mt-24 border-t border-line pt-5">
      {sent ? (
        <p role="status" className="cell whitespace-normal">
          Flagged. The editor will look at it.
        </p>
      ) : (
        <details>
          <summary className="cell mark-hover w-fit cursor-pointer uppercase">Flag this {kind}</summary>
          <form onSubmit={submit} className="mt-5">
            <fieldset>
              <legend className="label">What is wrong with it?</legend>
              <div className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-2">
                {REASONS.map(([value, label]) => (
                  <label key={value} className="flex cursor-pointer items-center gap-2.5 py-1 text-sm">
                    <input
                      type="radio"
                      name="flag-reason"
                      value={value}
                      checked={reason === value}
                      onChange={(event) => isFlagReason(event.target.value) && setReason(event.target.value)}
                      className="accent-ink"
                    />
                    {label}
                  </label>
                ))}
              </div>
            </fieldset>
            <label htmlFor="flag-note" className="label mt-5 block">
              Where is it? (optional)
            </label>
            <textarea
              id="flag-note"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={MAX_FLAG_NOTE}
              rows={2}
              className="field-area mt-2"
            />
            <div className="sr-only" aria-hidden>
              <label htmlFor="flag-check">Leave this empty</label>
              <input id="flag-check" type="text" value={trap} onChange={(event) => setTrap(event.target.value)} tabIndex={-1} autoComplete="off" />
            </div>
            {error && (
              <p role="alert" className="mt-4 text-sm text-destructive">
                {error}
              </p>
            )}
            <div className="mt-5 flex flex-wrap items-center gap-4">
              <button type="submit" disabled={pending || !reason} className="btn btn-ghost disabled:cursor-not-allowed disabled:opacity-50">
                {pending ? "Sending" : "Send flag"}
              </button>
              <span className="cell whitespace-normal text-muted-foreground">Only the editor sees this</span>
            </div>
          </form>
        </details>
      )}
    </section>
  );
}
