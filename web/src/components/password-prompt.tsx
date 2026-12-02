import * as React from "react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

type Opts = { title: string; description?: React.ReactNode; confirm?: string }
type Pending = Opts & { resolve: (v: string | null) => void }

const PasswordPromptContext = React.createContext<(o: Opts) => Promise<string | null>>(async () => null)

/**
 * Asks for the admin password again before a change that would let someone with a borrowed
 * session keep access. Resolves to the password, or null when dismissed.
 */
export function PasswordPromptProvider({ children }: { children: React.ReactNode }) {
  const [pending, setPending] = React.useState<Pending | null>(null)
  const [pw, setPw] = React.useState("")
  const ask = React.useCallback(
    (o: Opts) =>
      new Promise<string | null>((resolve) => {
        setPw("")
        setPending({ ...o, resolve })
      }),
    [],
  )
  const close = (v: string | null) => {
    pending?.resolve(v)
    setPending(null)
    setPw("")
  }
  return (
    <PasswordPromptContext.Provider value={ask}>
      {children}
      <Dialog open={!!pending} onOpenChange={(o) => !o && close(null)}>
        <DialogContent className="sm:max-w-sm">
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault()
              if (pw) close(pw)
            }}
          >
            <DialogHeader>
              <DialogTitle>{pending?.title}</DialogTitle>
              <DialogDescription>
                {pending?.description ?? "Enter your admin password to confirm this change."}
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-2">
              <Label htmlFor="reauth-password">Admin password</Label>
              <Input
                id="reauth-password"
                type="password"
                autoComplete="current-password"
                autoFocus
                value={pw}
                onChange={(e) => setPw(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => close(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={!pw}>
                {pending?.confirm ?? "Confirm"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </PasswordPromptContext.Provider>
  )
}

export const usePasswordPrompt = () => React.useContext(PasswordPromptContext)
