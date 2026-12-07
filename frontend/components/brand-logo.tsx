import { BookOpenCheck } from "lucide-react";

export function BrandLogo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#2463A6] text-white shadow-sm">
        <BookOpenCheck className="h-4.5 w-4.5" />
        <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-[#FF9B42]" />
      </span>
      {!compact && (
        <span className="flex flex-col leading-none">
          <span className="text-sm font-bold tracking-tight text-brand-deep">
            LearnLess <span className="text-[#FF9B42]">AI</span>
          </span>
          <span className="text-[10px] font-medium text-muted-foreground">
            Learn More. Watch Less.
          </span>
        </span>
      )}
    </span>
  );
}
