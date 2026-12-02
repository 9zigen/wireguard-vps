import * as React from "react"

import { cn } from "@/lib/utils"

// A panel is a filled, borderless surface; its tone sets it apart from its neighbours.
export type CardTone = "stone" | "sky" | "mint" | "peach" | "sand"
/** The fill of each tone, for surfaces that are not a Card (dialog sections, picker tiles). */
export const toneClass: Record<CardTone, string> = {
  stone: "bg-tint-stone",
  sky: "bg-tint-sky",
  mint: "bg-tint-mint",
  peach: "bg-tint-peach",
  sand: "bg-tint-sand",
}

/** Tones in the order neighbouring tiles use them, so adjacent ones never match. */
export const TONE_CYCLE: CardTone[] = ["sky", "peach", "mint", "sand", "stone"]

function Card({ className, tone = "stone", ...props }: React.ComponentProps<"div"> & { tone?: CardTone }) {
  return (
    <div
      data-slot="card"
      data-tone={tone}
      className={cn(
        "flex flex-col gap-5 rounded-2xl py-5 text-card-foreground sm:gap-6 sm:py-6",
        toneClass[tone],
        className,
      )}
      {...props}
    />
  )
}

function CardHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-header"
      className={cn(
        "@container/card-header grid auto-rows-min grid-rows-[auto_auto] items-start gap-1.5 px-4 has-data-[slot=card-action]:grid-cols-[1fr_auto] sm:px-6 [.border-b]:pb-6",
        className,
      )}
      {...props}
    />
  )
}

// A heading, so screen-reader users can jump between panels.
function CardTitle({ className, ...props }: React.ComponentProps<"h2">) {
  return <h2 data-slot="card-title" className={cn("leading-none font-semibold", className)} {...props} />
}

function CardDescription({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="card-description" className={cn("text-sm text-muted-foreground", className)} {...props} />
}

function CardAction({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-action"
      className={cn("col-start-2 row-span-2 row-start-1 self-start justify-self-end", className)}
      {...props}
    />
  )
}

function CardContent({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="card-content" className={cn("px-4 sm:px-6", className)} {...props} />
}

function CardFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-footer"
      className={cn("flex items-center px-4 sm:px-6 [.border-t]:pt-6", className)}
      {...props}
    />
  )
}

export { Card, CardHeader, CardFooter, CardTitle, CardAction, CardDescription, CardContent }
