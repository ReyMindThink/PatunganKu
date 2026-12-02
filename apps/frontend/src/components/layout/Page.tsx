import type { ReactNode } from "react";
import RoundButton from "@/components/ui/RoundButton";
import "./Page.css";
import "./PageHeader.css";

/** Full-height page wrapper. */
export function Page({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <main className={`page ${className}`.trim()}>{children}</main>;
}

/** Top bar with back button, title and subtitle. */
export function PageHeader({
  title,
  subtitle,
  backLabel = "Kembali",
  onBack,
}: {
  title: string;
  subtitle: string;
  backLabel?: string;
  onBack: () => void;
}) {
  return (
    <header className="page-header">
      <RoundButton type="back" label={backLabel} onClick={onBack} />
      <div>
        <strong>{title}</strong>
        <span>{subtitle}</span>
      </div>
    </header>
  );
}
