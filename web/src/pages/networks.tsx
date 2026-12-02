import * as React from "react"
import { EllipsisIcon, GlobeIcon, PencilIcon, PlusIcon, RouteIcon, ShieldOffIcon, Trash2Icon } from "lucide-react"
import { toast } from "sonner"

import { useConfirm } from "@/components/confirm"
import { Field, SwitchRow } from "@/components/field"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Scenarios } from "@/components/scenarios"
import { api, type AppState, type Egress, type Network, useApiMutation } from "@/lib/api"
import { NETWORK_TEMPLATES, type NetworkTemplateId } from "@/lib/templates"
import { cn } from "@/lib/utils"

function uniqueName(state: AppState, base: string) {
  if (!base) return ""
  let name = base
  for (let i = 2; state.networks.some((n) => n.name === name); i++) name = `${base}-${i}`
  return name
}

export function EgressBadge({ n, state }: { n: Network; state: AppState }) {
  if (n.egress === "nat")
    return (
      <Badge variant="success">
        <GlobeIcon /> VPS NAT
      </Badge>
    )
  if (n.egress === "peer")
    return (
      <Badge variant="warning">
        <RouteIcon /> via {state.peers.find((p) => p.id === n.exit_peer_id)?.name ?? "?"}
      </Badge>
    )
  return (
    <Badge variant="outline" className="text-muted-foreground">
      <ShieldOffIcon /> no internet
    </Badge>
  )
}

export function NetworksPage({ state }: { state: AppState }) {
  const [editing, setEditing] = React.useState<{ network?: Network; template?: NetworkTemplateId } | null>(null)
  const confirm = useConfirm()
  const del = useApiMutation((id: string) => api("DELETE", `/api/networks/${id}`), { success: "Network deleted" })

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <Card className="gap-0 pb-0">
        <CardHeader className="flex flex-col gap-4 border-b pb-4 sm:flex-row sm:items-center">
          <div className="grid gap-1 sm:mr-auto">
            <CardTitle>Networks</CardTitle>
            <CardDescription>
              Each network is its own WireGuard interface, subnet and UDP port, with its own internet egress.
            </CardDescription>
          </div>
          <Button onClick={() => setEditing({})}>
            <PlusIcon /> Add network
          </Button>
        </CardHeader>
        <CardContent className="px-0">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="pl-6">Name</TableHead>
                <TableHead>Interface</TableHead>
                <TableHead>Subnets</TableHead>
                <TableHead>Server IP</TableHead>
                <TableHead>Egress</TableHead>
                <TableHead>Peers</TableHead>
                <TableHead>Options</TableHead>
                <TableHead className="w-12 pr-6" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {state.networks.map((n) => {
                const count = state.peers.filter((p) => p.network_id === n.id).length
                return (
                  <TableRow key={n.id}>
                    <TableCell className="pl-6 font-medium">{n.name}</TableCell>
                    <TableCell className="font-mono text-xs">
                      {n.iface} <span className="text-muted-foreground">:{n.port}/udp</span>
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      {n.cidr}
                      {n.cidr6 && <div className="text-muted-foreground">{n.cidr6}</div>}
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      {n.server_ip}
                      {n.server_ip6 && <div className="text-muted-foreground">{n.server_ip6}</div>}
                    </TableCell>
                    <TableCell>
                      <EgressBadge n={n} state={state} />
                    </TableCell>
                    <TableCell className="tabular-nums">{count}</TableCell>
                    <TableCell>
                      <div className="flex gap-1">
                        {n.isolate && <Badge variant="outline">isolated</Badge>}
                        <Badge variant="outline">MTU {n.mtu}</Badge>
                      </div>
                    </TableCell>
                    <TableCell className="pr-6">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${n.name}`}>
                            <EllipsisIcon />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onSelect={() => setEditing({ network: n })}>
                            <PencilIcon /> Edit
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            variant="destructive"
                            disabled={state.networks.length === 1}
                            onSelect={async () => {
                              if (
                                await confirm({
                                  title: `Delete ${n.name}?`,
                                  description: count
                                    ? `Its ${count} peer(s) are deleted too and the interface ${n.iface} is removed.`
                                    : `The interface ${n.iface} is removed.`,
                                  confirm: "Delete",
                                  destructive: true,
                                })
                              )
                                del.mutate(n.id, { onError: (e) => toast.error(e.message) })
                            }}
                          >
                            <Trash2Icon /> Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <div className="grid gap-1">
        <h2 className="text-lg font-semibold">Scenarios</h2>
        <p className="text-sm text-muted-foreground">
          Common setups, wired up with a click. Everything stays editable.
        </p>
      </div>
      <Scenarios state={state} onNewNetwork={(template) => setEditing({ template })} />

      {editing && (
        <NetworkDialog
          state={state}
          network={editing.network ?? null}
          template={editing.template}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  )
}

function NetworkDialog({
  state,
  network,
  template,
  onClose,
}: {
  state: AppState
  network: Network | null
  template?: NetworkTemplateId
  onClose: () => void
}) {
  const defaults = React.useMemo(() => {
    let i = 0
    while (state.networks.some((n) => n.iface === `wg${i}`)) i++
    let port = 51820
    while (state.networks.some((n) => n.port === port)) port++
    return { iface: `wg${i}`, port, cidr: `10.${8 + i}.0.0/24` }
  }, [state.networks])

  const tpl = NETWORK_TEMPLATES.find((t) => t.id === template)
  const [picked, setPicked] = React.useState<NetworkTemplateId>(template ?? "access")
  const [f, setF] = React.useState({
    name: network?.name ?? uniqueName(state, tpl?.values.name ?? (template ? "" : "remote")),
    iface: network?.iface ?? defaults.iface,
    port: String(network?.port ?? defaults.port),
    cidr: network?.cidr ?? defaults.cidr,
    cidr6: network?.cidr6 ?? "",
    mtu: String(network?.mtu ?? 1420),
    dns: network?.dns ?? "",
    egress: (network?.egress ?? tpl?.values.egress ?? "nat") as Egress,
    exit_peer_id: network?.exit_peer_id ?? "",
    isolate: network?.isolate ?? false,
  })
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }))
  const [err, setErr] = React.useState("")
  const peers = network ? state.peers.filter((p) => p.network_id === network.id) : []

  const save = useApiMutation(
    () => {
      const body = {
        ...f,
        port: Number(f.port),
        mtu: Number(f.mtu),
        exit_peer_id: f.egress === "peer" ? f.exit_peer_id : "",
      }
      return network ? api("PUT", `/api/networks/${network.id}`, body) : api("POST", "/api/networks", body)
    },
    { success: network ? "Network saved" : "Network created", onSuccess: onClose },
  )

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{network ? `Edit ${network.name}` : "Add network"}</DialogTitle>
          <DialogDescription>
            {network
              ? "Its own WireGuard interface, subnet and UDP port."
              : "Pick what the network is for – a new WireGuard interface with its own subnet and UDP port."}
          </DialogDescription>
        </DialogHeader>
        <form
          id="net-form"
          className="grid gap-5"
          onSubmit={(e) => {
            e.preventDefault()
            setErr("")
            save.mutate(undefined, { onError: (e) => setErr(e.message) })
          }}
        >
          {!network && (
            <div className="grid gap-2 sm:grid-cols-3">
              {NETWORK_TEMPLATES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setPicked(t.id)
                    setF((x) => ({
                      ...x,
                      egress: (t.values.egress ?? x.egress) as Egress,
                      name:
                        t.values.name &&
                        (!x.name || NETWORK_TEMPLATES.some((o) => x.name.startsWith(o.values.name ?? "\0")))
                          ? uniqueName(state, t.values.name)
                          : x.name,
                    }))
                  }}
                  className={cn(
                    "grid gap-1 rounded-xl border p-3 text-left transition-colors outline-none hover:bg-accent/50 focus-visible:ring-[3px] focus-visible:ring-ring/50",
                    picked === t.id && "border-primary bg-accent/40 ring-1 ring-primary",
                  )}
                >
                  <span className="flex items-center gap-2 text-sm font-semibold">
                    <t.icon className="size-4" /> {t.title}
                  </span>
                  <span className="text-xs leading-relaxed text-muted-foreground">{t.description}</span>
                </button>
              ))}
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name">
              <Input value={f.name} onChange={(e) => set("name", e.target.value)} required autoFocus />
            </Field>
            <Field label="Interface">
              <Input className="font-mono" value={f.iface} onChange={(e) => set("iface", e.target.value)} />
            </Field>
            <Field label="Listen port (UDP)" hint="Open it in your provider's firewall.">
              <Input type="number" value={f.port} onChange={(e) => set("port", e.target.value)} />
            </Field>
            <Field label="MTU">
              <Input type="number" value={f.mtu} onChange={(e) => set("mtu", e.target.value)} />
            </Field>
            <Field label="IPv4 subnet">
              <Input className="font-mono" value={f.cidr} onChange={(e) => set("cidr", e.target.value)} />
            </Field>
            <Field label="IPv6 subnet (optional)">
              <Input
                className="font-mono"
                value={f.cidr6}
                onChange={(e) => set("cidr6", e.target.value)}
                placeholder="fd42:42:42::/64"
              />
            </Field>
          </div>
          <Field label="Client DNS (optional)">
            <Input value={f.dns} onChange={(e) => set("dns", e.target.value)} placeholder="server default" />
          </Field>

          <Field
            label="Internet egress"
            hint={
              !network
                ? "To use an exit peer, create the network and add the peer first."
                : f.egress === "peer"
                  ? "The exit peer gets AllowedIPs 0.0.0.0/0 on the server, and its config includes forwarding and NAT rules. If it goes offline, internet traffic is dropped rather than leaking via the VPS."
                  : undefined
            }
          >
            <Select value={f.egress} onValueChange={(v) => set("egress", v as Egress)}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="nat">VPS – NAT out of the WAN interface</SelectItem>
                <SelectItem value="peer" disabled={!peers.length}>
                  Exit peer – route through a peer in this network
                </SelectItem>
                <SelectItem value="none">None – private network only</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          {f.egress === "peer" && (
            <Field label="Exit peer">
              <Select value={f.exit_peer_id} onValueChange={(v) => set("exit_peer_id", v)}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Choose a peer…" />
                </SelectTrigger>
                <SelectContent>
                  {peers.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name} <span className="font-mono text-xs text-muted-foreground">{p.address}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          )}

          <SwitchRow title="Isolate peers" description="Block peer-to-peer traffic inside this network.">
            <Switch checked={f.isolate} onCheckedChange={(v) => set("isolate", v)} />
          </SwitchRow>

          {network && (f.cidr !== network.cidr || f.cidr6 !== network.cidr6) && (
            <Alert variant="warning">
              <AlertDescription>
                Changing the subnet renumbers every peer – client configs must be re-downloaded.
              </AlertDescription>
            </Alert>
          )}
          {err && (
            <Alert variant="destructive">
              <AlertDescription>{err}</AlertDescription>
            </Alert>
          )}
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="net-form" disabled={save.isPending}>
            {network ? "Save" : "Create network"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
