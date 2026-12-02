import * as React from "react"
import { CopyIcon, DownloadIcon, ShieldAlertIcon, Undo2Icon } from "lucide-react"
import { toast } from "sonner"

import { Field, SwitchRow } from "@/components/field"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { api, type Peer } from "@/lib/api"
import { toList } from "@/lib/format"
import { isV6 } from "@/lib/templates"

type Mode = "inbound" | "full"

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }))
  const a = Object.assign(document.createElement("a"), { href: url, download: name })
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function copy(text: string) {
  navigator.clipboard.writeText(text).then(() => toast.success("Copied to clipboard"))
}

export function MikroTikExport({ peer, networkCidr }: { peer: Peer; networkCidr?: string }) {
  const [o, setO] = React.useState({
    mode: "inbound" as Mode,
    iface: "wg-vps",
    listen_port: "13232",
    lan_iface: "bridge",
    lan_subnets: peer.routed_subnets.filter((s) => !isV6(s)).join(", "),
    ipv6_inbound: false,
    dmz_host: "",
  })
  const set = <K extends keyof typeof o>(k: K, v: (typeof o)[K]) => setO((x) => ({ ...x, [k]: v }))
  const [out, setOut] = React.useState<{ script: string; removal: string } | null>(null)
  const [err, setErr] = React.useState("")
  const hasV6 = peer.public_prefixes.some(isV6)

  React.useEffect(() => {
    const t = setTimeout(() => {
      api<{ script: string; removal: string }>("POST", `/api/peers/${peer.id}/mikrotik`, {
        ...o,
        listen_port: Number(o.listen_port) || 0,
        lan_subnets: toList(o.lan_subnets),
      }).then(
        (r) => {
          setOut(r)
          setErr("")
        },
        (e) => setErr(e.message),
      )
    }, 250)
    return () => clearTimeout(t)
  }, [o, peer.id])

  const file = `wgdash-${o.iface}.rsc`

  return (
    <div className="grid gap-4">
      <Field
        label="Mode"
        hint={
          o.mode === "inbound"
            ? "Safe first test: the public IPv4 and IPv6 prefix reach your network and replies return through the VPS, but your LAN keeps browsing via your ISP over IPv4. Only IPv6 from the new public prefix uses the VPS. Nothing existing is changed."
            : "Case 1 in full: all LAN internet leaves from the VPS's public IP. Private destinations (other tunnels, 10/8, 172.16/12, 192.168/16, 100.64/10, ULA) still use your existing routes."
        }
      >
        <ToggleGroup
          type="single"
          variant="outline"
          value={o.mode}
          onValueChange={(v) => v && set("mode", v as Mode)}
          className="w-full"
        >
          <ToggleGroupItem value="inbound">Test · inbound only</ToggleGroupItem>
          <ToggleGroupItem value="full">Full · all LAN internet</ToggleGroupItem>
        </ToggleGroup>
      </Field>

      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="New interface" hint="Must not exist yet.">
          <Input className="font-mono" value={o.iface} onChange={(e) => set("iface", e.target.value)} />
        </Field>
        <Field label="Local listen port" hint="Pick one your other WireGuard interfaces don't use.">
          <Input type="number" value={o.listen_port} onChange={(e) => set("listen_port", e.target.value)} />
        </Field>
        <Field label="LAN interface" hint={hasV6 ? "The IPv6 prefix is advertised here." : "Usually the bridge."}>
          <Input className="font-mono" value={o.lan_iface} onChange={(e) => set("lan_iface", e.target.value)} />
        </Field>
      </div>

      {o.mode === "full" && (
        <Field label="LAN IPv4 subnets" hint="Sources whose internet traffic moves to the VPS.">
          <Input
            className="font-mono"
            value={o.lan_subnets}
            onChange={(e) => set("lan_subnets", e.target.value)}
            placeholder="192.168.88.0/24"
          />
        </Field>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        {peer.public_ipv4_resolved && (
          <Field
            label="DMZ host (optional)"
            hint={`Forward every port of ${peer.public_ipv4_resolved} to one LAN host. Otherwise add dst-nat rules with in-interface=${o.iface}.`}
          >
            <Input
              className="font-mono"
              value={o.dmz_host}
              onChange={(e) => set("dmz_host", e.target.value)}
              placeholder="192.168.88.10"
            />
          </Field>
        )}
        {hasV6 && (
          <SwitchRow
            title="Allow inbound IPv6 to the LAN"
            description="Fully transparent: every LAN device with a public IPv6 address is reachable from the internet. Leave off to rely on the router's firewall."
          >
            <Switch checked={o.ipv6_inbound} onCheckedChange={(v) => set("ipv6_inbound", v)} />
          </SwitchRow>
        )}
      </div>

      {err && (
        <Alert variant="destructive">
          <AlertDescription>{err}</AlertDescription>
        </Alert>
      )}

      {out && !err && (
        <>
          <div className="grid gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-medium">RouterOS 7 script</span>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={() => copy(out.script)}>
                  <CopyIcon /> Copy
                </Button>
                <Button size="sm" onClick={() => download(file, out.script)}>
                  <DownloadIcon /> {file}
                </Button>
              </div>
            </div>
            <pre className="max-h-72 overflow-auto rounded-lg bg-muted p-3 font-mono text-[11px] leading-relaxed">
              {out.script}
            </pre>
          </div>

          <ol className="grid gap-1.5 text-xs leading-relaxed text-muted-foreground">
            <li>
              <b className="text-foreground">1.</b> Back up first:{" "}
              <code className="font-mono">/export file=before-wgdash</code>.
            </li>
            <li>
              <b className="text-foreground">2.</b> Upload <code className="font-mono">{file}</code> in Winbox → Files
              and run <code className="font-mono">/import file-name={file}</code> (or paste it into a New Terminal).
            </li>
            <li>
              <b className="text-foreground">3.</b> Check the handshake:{" "}
              <code className="font-mono">/interface wireguard peers print detail where interface={o.iface}</code>, or
              watch the status on the Peers page.
            </li>
            <li>
              <b className="text-foreground">4.</b> Test from outside, e.g.{" "}
              <code className="font-mono">curl -6 https://ifconfig.co</code> on a LAN host shows the public prefix
              {o.mode === "full" && (
                <>
                  , and <code className="font-mono">curl -4 https://ifconfig.co</code> shows{" "}
                  {peer.public_ipv4_resolved || "the VPS IP"}
                </>
              )}
              .
            </li>
          </ol>

          <details className="group rounded-lg border">
            <summary className="flex cursor-pointer items-center gap-2 p-3 text-sm font-medium">
              <Undo2Icon className="size-4" /> Undo script
              <span className="font-normal text-muted-foreground">removes only what this script added</span>
            </summary>
            <div className="grid gap-2 border-t p-3">
              <pre className="max-h-48 overflow-auto rounded-lg bg-muted p-3 font-mono text-[11px] leading-relaxed">
                {out.removal}
              </pre>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={() => copy(out.removal)}>
                  <CopyIcon /> Copy
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => download(`wgdash-${o.iface}-remove.rsc`, out.removal)}
                >
                  <DownloadIcon /> Download
                </Button>
              </div>
            </div>
          </details>

          <Alert>
            <ShieldAlertIcon />
            <AlertTitle>Doesn't touch your existing setup</AlertTitle>
            <AlertDescription>
              <p>
                It adds a new interface, its own routing table and rules, and firewall rules for {o.iface} only.
                Everything is tagged <code className="font-mono">wgdash {o.iface}</code>, and re-running the script
                replaces its own earlier objects. Check that {networkCidr ?? "the VPN subnet"} and the public prefix
                don't overlap subnets your other private connections already use.
              </p>
            </AlertDescription>
          </Alert>
        </>
      )}
    </div>
  )
}
