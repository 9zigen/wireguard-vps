import * as React from "react"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { buttonVariants } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

type Opts = {
  title: string
  description?: React.ReactNode
  confirm?: string
  destructive?: boolean
  /** for changes that cannot be undone: the confirm button waits until this exact text is typed */
  typeToConfirm?: string
}
type Pending = Opts & { resolve: (v: boolean) => void }

const ConfirmContext = React.createContext<(o: Opts) => Promise<boolean>>(async () => false)

export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [pending, setPending] = React.useState<Pending | null>(null)
  const [typed, setTyped] = React.useState("")
  const typedRef = React.useRef<HTMLInputElement>(null)
  const confirm = React.useCallback(
    (o: Opts) =>
      new Promise<boolean>((resolve) => {
        setTyped("")
        setPending({ ...o, resolve })
      }),
    [],
  )
  // keep showing the last request while the dialog animates closed, instead of falling back to defaults
  const last = React.useRef<Pending | null>(null)
  if (pending) last.current = pending
  const shown = pending ?? last.current
  const locked = !!shown?.typeToConfirm && typed.trim() !== shown.typeToConfirm
  const close = (v: boolean) => {
    pending?.resolve(v)
    setPending(null)
  }
  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <AlertDialog open={!!pending} onOpenChange={(o) => !o && close(false)}>
        <AlertDialogContent
          onOpenAutoFocus={(e) => {
            if (!shown?.typeToConfirm) return
            e.preventDefault()
            typedRef.current?.focus()
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>{shown?.title}</AlertDialogTitle>
            {shown?.description && <AlertDialogDescription>{shown.description}</AlertDialogDescription>}
          </AlertDialogHeader>
          {shown?.typeToConfirm && (
            <div className="grid gap-2">
              <Label htmlFor="confirm-typed" className="font-normal text-muted-foreground">
                Type <span className="font-mono font-medium text-foreground">{shown.typeToConfirm}</span> to confirm
              </Label>
              <Input
                id="confirm-typed"
                ref={typedRef}
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                autoComplete="off"
                spellCheck={false}
              />
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => close(false)}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className={shown?.destructive ? buttonVariants({ variant: "destructive" }) : undefined}
              disabled={locked}
              onClick={() => close(true)}
            >
              {shown?.confirm ?? "Confirm"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </ConfirmContext.Provider>
  )
}

export const useConfirm = () => React.useContext(ConfirmContext)
