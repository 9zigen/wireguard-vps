import * as React from "react"
import { CopyIcon, DownloadIcon, RefreshCwIcon, XIcon } from "lucide-react"
import { toast } from "sonner"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { api, type UpdateInfo, useApiMutation } from "@/lib/api"
import { ago } from "@/lib/format"

export const UPDATE_COMMAND = "sudo wgdash update"

const DISMISS_KEY = "wgdash-update-dismissed"

function readDismissed(): string {
  try {
    return localStorage.getItem(DISMISS_KEY) ?? ""
  } catch {
    return ""
  }
}

function CommandLine() {
  return (
    <span className="inline-flex items-center gap-1 align-middle">
      <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground">{UPDATE_COMMAND}</code>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label="Copy the update command"
        onClick={() => navigator.clipboard.writeText(UPDATE_COMMAND).then(() => toast.success("Copied to clipboard"))}
      >
        <CopyIcon />
      </Button>
    </span>
  )
}

/** Banner shown on every page while a newer release exists; dismissing hides it for that release only. */
export function UpdateBanner({ update }: { update: UpdateInfo }) {
  const [dismissed, setDismissed] = React.useState(readDismissed)
  if (!update.available || dismissed === update.latest) return null
  return (
    <Alert>
      <DownloadIcon />
      <AlertTitle className="flex items-center gap-2">
        wgdash {update.latest} is available
        <Button
          variant="ghost"
          size="icon-sm"
          className="-my-1 ml-auto"
          aria-label="Dismiss until the next release"
          onClick={() => {
            try {
              localStorage.setItem(DISMISS_KEY, update.latest)
            } catch {
              // private mode: hide it for this page view only
            }
            setDismissed(update.latest)
          }}
        >
          <XIcon />
        </Button>
      </AlertTitle>
      <AlertDescription>
        <p>
          You are running {update.current}. To update, run <CommandLine /> on the VPS – peers stay connected and your
          configuration is kept.{" "}
          <a className="underline underline-offset-2" href={update.url} target="_blank" rel="noreferrer">
            Release notes
          </a>
        </p>
      </AlertDescription>
    </Alert>
  )
}

/** Settings card: installed version, latest release, manual check. */
export function UpdateCard({ update }: { update: UpdateInfo }) {
  const check = useApiMutation(() => api<UpdateInfo & { ok: boolean }>("POST", "/api/update/check"))
  const now = Math.floor(Date.now() / 1000)
  return (
    <Card>
      <CardHeader>
        <CardTitle>Software</CardTitle>
        <CardDescription>
          {update.enabled
            ? "wgdash asks GitHub for new releases twice a day. Nothing is installed automatically."
            : "Update checks are turned off (WGDASH_UPDATE_CHECK=0)."}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-muted-foreground">Installed</span>
          <Badge variant="outline" className="font-mono">
            {update.current || "unknown"}
          </Badge>
          {update.latest && (
            <>
              <span className="text-muted-foreground">Latest</span>
              <Badge variant={update.available ? "success" : "outline"} className="font-mono">
                {update.latest}
              </Badge>
            </>
          )}
          {update.enabled && (
            <span className="text-xs text-muted-foreground">
              {update.checked_at ? `checked ${ago(update.checked_at, now)}` : "not checked yet"}
            </span>
          )}
        </div>
        {update.error && <p className="text-xs text-destructive-text">The last check failed: {update.error}</p>}
        {update.available ? (
          <p className="leading-relaxed">
            Run <CommandLine /> on the VPS. It downloads the release, verifies its checksum, replaces the binary and
            restarts the service.{" "}
            <a className="underline underline-offset-2" href={update.url} target="_blank" rel="noreferrer">
              Release notes
            </a>
          </p>
        ) : (
          update.latest && !update.error && <p className="text-muted-foreground">You are up to date.</p>
        )}
      </CardContent>
      {update.enabled && (
        <CardFooter className="justify-end">
          <Button
            variant="outline"
            disabled={check.isPending}
            onClick={() =>
              check.mutate(undefined, {
                onError: (e) => toast.error(e.message),
                onSuccess: (r) => {
                  const u = r as unknown as UpdateInfo
                  if (u.error) toast.error("Could not check for updates", { description: u.error })
                  else toast.success(u.available ? `wgdash ${u.latest} is available` : "You are up to date")
                },
              })
            }
          >
            <RefreshCwIcon className={check.isPending ? "animate-spin" : ""} /> Check now
          </Button>
        </CardFooter>
      )}
    </Card>
  )
}
