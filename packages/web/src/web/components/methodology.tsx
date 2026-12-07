import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";

export function Methodology({ id, children }: { id: string; children: ReactNode }) {
  return (
    <section className="panel methodology" id={id} tabIndex={-1} aria-labelledby={`${id}-heading`}>
      <h2 id={`${id}-heading`}>Metodologia</h2>
      <div className="methodology-topics">{children}</div>
    </section>
  );
}

export function MethodTopic({
  id,
  title,
  children,
}: {
  id?: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <details className="methodology-topic" id={id}>
      <summary>
        {title}
        <ChevronDown size={18} aria-hidden="true" />
      </summary>
      <div className="methodology-body">{children}</div>
    </details>
  );
}
