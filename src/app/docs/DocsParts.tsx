import { CopyBlock as SharedCopyBlock } from "@/components/CopyBlock";
import type { InstallCommand } from "@/lib/models/publish";

export function CodeBlock({ title, children }: { title?: string; children: string }) {
  return (
    <div className="my-4 overflow-hidden border border-line bg-well">
      {title && <div className="label border-b border-line px-4 py-2">{title}</div>}
      <pre className="overflow-x-auto p-4 text-[13px] leading-relaxed sm:text-sm">
        <code className="font-mono text-foreground/85">{children}</code>
      </pre>
    </div>
  );
}

export function CopyBlock({ title, children }: { title?: string; children: string }) {
  return (
    <div className="my-4">
      <SharedCopyBlock code={children} filename={title ?? "code"} maxHeight="36rem" />
    </div>
  );
}

export function SideLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} className="block text-sm text-muted-foreground hover:text-foreground transition-colors py-1">
      {children}
    </a>
  );
}

export function CommandRow({ label, command, note }: InstallCommand) {
  return (
    <li className="row-line grid gap-x-6 gap-y-2 py-4 sm:grid-cols-[11rem_1fr]">
      <span className="cell pt-1 uppercase text-ink">{label}</span>
      <div className="min-w-0">
        <code className="block overflow-x-auto font-mono text-[13px] text-foreground sm:text-sm">{command}</code>
        <p className="font-prose mt-1 text-sm leading-relaxed text-muted-foreground">{note}</p>
      </div>
    </li>
  );
}

export function StepCard({ number, title, desc }: { number: string; title: string; desc: string }) {
  return (
    <li className="row-line grid grid-cols-[2.5rem_1fr] gap-4">
      <span className="cell pt-1 text-ink">{number}</span>
      <div>
        <p className="text-base font-semibold">{title}</p>
        <p className="font-prose mt-1 text-base leading-relaxed text-muted-foreground">{desc}</p>
      </div>
    </li>
  );
}
