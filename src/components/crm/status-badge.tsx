import { cn } from "@/lib/utils";
import { humanize, toneFor, type Tone } from "@/lib/constants";

const TONE_CLASSES: Record<Tone, string> = {
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning",
  info: "bg-info-soft text-info",
  danger: "bg-danger-soft text-danger",
  violet: "bg-violet-soft text-violet",
  neutral: "bg-neutral-soft text-muted-foreground",
  primary: "bg-primary-soft text-accent-foreground",
};

export function StatusBadge({
  value,
  tone,
  label,
  className,
}: {
  value: string | null | undefined;
  tone?: Tone;
  label?: string;
  className?: string;
}) {
  const t = tone ?? toneFor(value);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold",
        TONE_CLASSES[t],
        className,
      )}
    >
      <span className="size-1.5 rounded-full bg-current opacity-70" />
      {label ?? humanize(value)}
    </span>
  );
}

export function toneClass(t: Tone) {
  return TONE_CLASSES[t];
}
