import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

/** Одна главная кнопка на экран (variant="default"); остальные — secondary/ghost. */
const buttonVariants = cva(
  "transition-ui inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-sm text-[length:var(--text-base)] font-medium disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-[var(--control-icon-size)] [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-primary-bg text-primary-bg-fg hover:brightness-95",
        secondary: "border border-border bg-card text-foreground hover:bg-muted",
        ghost: "text-muted-foreground hover:bg-muted hover:text-foreground",
        destructive: "border border-destructive bg-card text-foreground hover:bg-destructive hover:text-on-critical"
      },
      size: { default: "h-[var(--control-height)] px-4", sm: "h-[var(--control-height-compact)] px-3 text-[length:var(--text-sm)]", icon: "size-[var(--control-height)]" }
    },
    defaultVariants: { variant: "secondary", size: "default" }
  }
);

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(function Button({ className, variant, size, asChild = false, ...props }, ref) {
  const Comp = asChild ? Slot : "button";
  return <Comp ref={ref} className={cn(buttonVariants({ variant, size }), className)} {...props} />;
});

export { buttonVariants };
