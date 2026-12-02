import * as React from "react"
import { ShieldCheckIcon } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { api, queryClient } from "@/lib/api"

export function LoginPage() {
  const [pw, setPw] = React.useState("")
  const [err, setErr] = React.useState("")
  const [busy, setBusy] = React.useState(false)

  return (
    <div className="flex min-h-svh items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <CardHeader className="text-center">
          <div className="mx-auto mb-2 flex size-10 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <ShieldCheckIcon className="size-5" />
          </div>
          <CardTitle className="text-xl">wgdash</CardTitle>
          <CardDescription>Sign in to manage your WireGuard server</CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="grid gap-4"
            onSubmit={async (e) => {
              e.preventDefault()
              setErr("")
              setBusy(true)
              try {
                await api("POST", "/api/login", { password: pw })
                await queryClient.invalidateQueries()
              } catch (e) {
                setErr((e as Error).message)
              } finally {
                setBusy(false)
              }
            }}
          >
            <div className="grid gap-2">
              <Label htmlFor="pw">Admin password</Label>
              <Input
                id="pw"
                type="password"
                autoComplete="current-password"
                autoFocus
                value={pw}
                onChange={(e) => setPw(e.target.value)}
              />
            </div>
            {err && (
              <Alert variant="destructive">
                <AlertDescription>{err}</AlertDescription>
              </Alert>
            )}
            <Button type="submit" className="w-full" disabled={busy || !pw}>
              Sign in
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
