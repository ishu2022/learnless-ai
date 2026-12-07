import { cva, type VariantProps } from "class-variance-authority";
import * as React from "react";

import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold",
  {
    variants: {
      variant: {
        primary: "bg-[#E2EEFF] text-[#174A83] dark:bg-accent dark:text-accent-foreground",
        orange: "bg-[#FFF0DF] text-[#9A4E08] dark:bg-peach dark:text-[#FFBE7B]",
        success: "bg-[#DDF4EC] text-[#16654B] dark:bg-mint dark:text-[#7FE2BE]",
        warning: "bg-[#FFF0DF] text-[#9A4E08] dark:bg-peach dark:text-[#FFBE7B]",
        lavender: "bg-[#F1EAFE] text-[#5B3CA6] dark:bg-lavender dark:text-[#CDBBFA]",
        destructive: "bg-destructive/15 text-destructive",
        muted: "bg-muted text-muted-foreground",
      },
    },
    defaultVariants: { variant: "muted" },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
