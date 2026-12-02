import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Slot as SlotPrimitive } from "radix-ui"

import { cn } from "@/lib/utils"

const badgeVariants = cva(
  "inline-flex items-center justify-center rounded-md border px-2 py-0.5 text-xs font-medium w-fit whitespace-nowrap shrink-0 [&>svg]:size-3 gap-1 [&>svg]:pointer-events-none focus-visible:border-ring focus-visible:ring-ring focus-visible:ring-2 transition-[color,box-shadow] overflow-hidden",
  {
    variants: {
      variant: {
        default: "border-transparent bg-primary text-primary-foreground [a&]:hover:bg-primary/90",
        // neutral chips are fills, not outlines: they read on white dialogs and on tinted panels alike
        secondary: "border-transparent bg-foreground/[0.07] text-foreground [a&]:hover:bg-foreground/10",
        destructive: "border-transparent bg-destructive/10 text-destructive-text dark:bg-destructive/20",
        outline: "border-transparent bg-foreground/[0.045] text-foreground [a&]:hover:bg-foreground/[0.08]",
        success: "border-transparent bg-success/20 text-success-text",
        warning: "border-transparent bg-warning/25 text-warning-text",
        // reachable from the internet: outlined as well as tinted, so it never reads as a status
        public: "border-public/40 bg-public/15 text-public-text",
      },
    },
    defaultVariants: { variant: "default" },
  },
)

function Badge({
  className,
  variant,
  asChild = false,
  ...props
}: React.ComponentProps<"span"> & VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? SlotPrimitive.Slot : "span"
  return <Comp data-slot="badge" className={cn(badgeVariants({ variant }), className)} {...props} />
}

export { Badge, badgeVariants }
