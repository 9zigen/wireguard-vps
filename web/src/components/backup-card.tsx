import * as React from "react"
import { useQueryClient } from "@tanstack/react-query"
import { DownloadIcon, UploadIcon } from "lucide-react"
import { toast } from "sonner"

import { useConfirm } from "@/components/confirm"
import { Field } from "@/components/field"
import { usePasswordPrompt } from "@/components/password-prompt"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { api, type MutationResult } from "@/lib/api"

type BackupFile = {
  wgdash_backup?: number
  version?: string
  created?: number
  encrypted?: boolean
  state?: { networks?: unknown[]; peers?: unknown[] }
}

function save(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }))
  const a = Object.assign(document.createElement("a"), { href: url, download: name })
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`

/** Settings card: download the configuration as one file, and put one back. */
export function BackupCard() {
  const ask = usePasswordPrompt()
  const confirm = useConfirm()
  const qc = useQueryClient()
  const [passphrase, setPassphrase] = React.useState("")
  const [busy, setBusy] = React.useState(false)
  const [file, setFile] = React.useState<{ name: string; data: BackupFile } | null>(null)
  const [filePass, setFilePass] = React.useState("")
  const picker = React.useRef<HTMLInputElement>(null)

  const download = async () => {
    const password = await ask({
      title: "Download a backup",
      description: passphrase
        ? "The file will be encrypted with your passphrase. Enter your admin password to continue."
        : "The file will contain every private key in readable form. Enter your admin password to continue.",
      confirm: "Download",
    })
    if (!password) return
    setBusy(true)
    try {
      const backup = await api<BackupFile>("POST", "/api/backup", { password, passphrase })
      save(`wgdash-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(backup, null, 2))
      toast.success("Backup downloaded", {
        description: passphrase ? "Keep the passphrase: without it the file cannot be restored." : undefined,
      })
      setPassphrase("")
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const choose = async (f: File | undefined) => {
    if (!f) return
    try {
      const data = JSON.parse(await f.text()) as BackupFile
      if (!data || typeof data !== "object" || !data.wgdash_backup) throw new Error("not a backup")
      setFile({ name: f.name, data })
      setFilePass("")
    } catch {
      setFile(null)
      toast.error("That file is not a wgdash backup.")
    }
  }

  const restore = async () => {
    if (!file) return
    const { data } = file
    const what = data.state
      ? `${count(data.state.networks?.length ?? 0, "network")} and ${count(data.state.peers?.length ?? 0, "peer")}`
      : "the networks and peers in the file"
    const ok = await confirm({
      title: "Replace the current configuration?",
      description: (
        <span className="grid gap-2">
          <span>
            Every network and peer on this server is replaced by {what} from{" "}
            <span className="font-mono text-foreground">{file.name}</span>. Peers that are not in the backup stop
            working.
          </span>
          <span>Your password, two-factor codes and passkeys stay as they are.</span>
        </span>
      ),
      confirm: "Restore the backup",
      destructive: true,
    })
    if (!ok) return
    const password = await ask({ title: "Restore a backup", confirm: "Restore" })
    if (!password) return
    setBusy(true)
    try {
      const r = await api<MutationResult>("POST", "/api/restore", { password, passphrase: filePass, backup: data })
      if (r.apply_errors?.length)
        toast.warning("Restored, but applying to the host failed", { description: r.apply_errors[0] })
      else toast.success("Backup restored")
      setFile(null)
      setFilePass("")
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
      qc.invalidateQueries()
    }
  }

  return (
    <Card tone="mint">
      <CardHeader>
        <CardTitle>Backup and restore</CardTitle>
        <CardDescription>
          One file with every network, peer and key, plus the server settings on this page. Sign-in settings are never
          included, so a backup cannot lock you out or weaken the login.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-6">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void download()
          }}
        >
          <Field
            label="Passphrase (optional)"
            htmlFor="backup-passphrase"
            hint="Encrypts the file. Without one, anyone who gets the file gets every key."
            className="w-full"
          >
            <div className="flex flex-wrap gap-2">
              <Input
                id="backup-passphrase"
                type="password"
                autoComplete="new-password"
                className="min-w-48 flex-1"
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
              />
              <Button type="submit" variant="outline" disabled={busy}>
                <DownloadIcon /> Download backup
              </Button>
            </div>
          </Field>
        </form>

        <div className="grid gap-3 border-t pt-6">
          <input
            ref={picker}
            type="file"
            accept="application/json,.json"
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            onChange={(e) => {
              void choose(e.target.files?.[0])
              e.target.value = ""
            }}
          />
          {file ? (
            <>
              <p className="text-sm leading-relaxed">
                <span className="font-mono">{file.name}</span>
                <span className="text-muted-foreground">
                  {" "}
                  · made by wgdash {file.data.version || "?"}
                  {file.data.created ? ` on ${new Date(file.data.created * 1000).toLocaleDateString()}` : ""}
                  {file.data.encrypted ? " · encrypted" : ""}
                </span>
              </p>
              {file.data.encrypted && (
                <Field label="Passphrase of this backup" htmlFor="restore-passphrase">
                  <Input
                    id="restore-passphrase"
                    type="password"
                    autoComplete="off"
                    value={filePass}
                    onChange={(e) => setFilePass(e.target.value)}
                  />
                </Field>
              )}
              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="outline" onClick={() => setFile(null)}>
                  Cancel
                </Button>
                <Button
                  variant="destructive"
                  disabled={busy || (!!file.data.encrypted && !filePass)}
                  onClick={() => void restore()}
                >
                  Restore this backup
                </Button>
              </div>
            </>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-muted-foreground">
                Restoring replaces the networks and peers on this server with those in the file.
              </p>
              <Button variant="outline" disabled={busy} onClick={() => picker.current?.click()}>
                <UploadIcon /> Restore from a file…
              </Button>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  )
}
