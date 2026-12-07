import { cva, type VariantProps } from "class-variance-authority";
import * as React from "react";

import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg font-semibold transition-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-55",
  {
    variants: {
      variant: {
        // Primary action CTA uses vibrant Orange (#FF9B42) with crisp deep-navy label
        primary:
          "bg-[#FF9B42] text-[#173353] shadow-sm hover:bg-[#F38C30] active:scale-[0.99]",
        blue: "bg-[#2463A6] text-white shadow-sm hover:bg-[#174A83]",
        secondary:
          "bg-[#F3F8FF] text-[#174A83] border border-[#D4E4F8] hover:bg-[#E4F0FF] dark:bg-muted dark:text-foreground dark:border-border",
        outline:
          "border border-[#C9DCF5] bg-card text-[#174A83] hover:bg-[#F3F8FF] dark:border-border dark:text-foreground dark:hover:bg-muted",
        ghost: "hover:bg-accent text-[#2463A6] dark:text-foreground",
        destructive: "bg-destructive text-white shadow-sm hover:bg-destructive/90",
      },
      size: {
        sm: "h-8 px-3 text-xs",
        md: "h-9 px-4 text-sm",
        lg: "h-11 px-6 text-sm",
        icon: "h-9 w-9 p-0",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export function Button({ className, variant, size, ...props }: ButtonProps) {
  return <button className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
