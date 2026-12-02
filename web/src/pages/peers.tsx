import * as React from "react"
import {
  ArrowDownIcon,
  ArrowUpIcon,
  EllipsisIcon,
  FileTextIcon,
  KeyRoundIcon,
  NetworkIcon,
  PencilIcon,
  PlusIcon,
  PowerIcon,
  QrCodeIcon,
  SearchIcon,
  Trash2Icon,
  UsersIcon,
} from "lucide-react"
import { toast } from "sonner"

import { useConfirm } from "@/components/confirm"
import { RoutingBadges } from "@/components/peer-badges"
import { usePeerDialogs } from "@/components/peer-dialog"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { api, type AppState, type Peer, type Status, useApiMutation } from "@/lib/api"
import { ago, fmtBytes } from "@/lib/format"
import { PEER_TEMPLATES } from "@/lib/templates"
import { cn } from "@/lib/utils"

type Rates = Record<string, { rx: number; tx: number }>

function useRates(status?: Status): Rates {
  const prev = React.useRef<Status | undefined>(undefined)
  const [rates, setRates] = React.useState<Rates>({})
  React.useEffect(() => {
    if (!status) return
    const p = prev.current
    if (p && status.now > p.now) {
      const dt = status.now - p.now
      const r: Rates = {}
      for (const [k, v] of Object.entries(status.peers)) {
        const o = p.peers[k]
        if (o) r[k] = { rx: Math.max(0, (v.rx - o.rx) / dt), tx: Math.max(0, (v.tx - o.tx) / dt) }
      }
      setRates(r)
    }
    prev.current = status
  }, [status])
  return rates
}

export function peerState(p: Peer, status?: Status) {
  const s = status?.peers[p.public_key]
  if (!p.enabled) return { tone: "off", label: "Disabled" } as const
  if (!s || !s.handshake) return { tone: "off", label: "Never connected" } as const
  return status!.now - s.handshake < 180
    ? ({ tone: "on", label: "Online" } as const)
    : ({ tone: "idle", label: "Idle" } as const)
}

function StatusDot({ tone }: { tone: "on" | "idle" | "off" }) {
  return (
    <span className="relative flex size-2">
      {tone === "on" && (
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-60" />
      )}
      <span
        className={cn(
          "relative inline-flex size-2 rounded-full",
          tone === "on" ? "bg-success" : tone === "idle" ? "bg-warning" : "bg-muted-foreground/40",
        )}
      />
    </span>
  )
}

function Stat({
  icon: Icon,
  label,
  value,
  sub,
}: {
  icon: React.ElementType
  label: string
  value: React.ReactNode
  sub?: React.ReactNode
}) {
  return (
    <Card className="gap-2 py-4">
      <CardHeader className="px-4">
        <CardDescription className="flex items-center gap-2">
          <Icon className="size-4" />
          {label}
        </CardDescription>
      </CardHeader>
      <CardContent className="px-4">
        <div className="text-2xl font-semibold tabular-nums">{value}</div>
        {sub && <div className="mt-0.5 text-xs text-muted-foreground">{sub}</div>}
      </CardContent>
    </Card>
  )
}

export function PeersPage({ state, status }: { state: AppState; status?: Status }) {
  const [filter, setFilter] = React.useState("all")
  const [q, setQ] = React.useState("")
  const dialogs = usePeerDialogs()
  const networkId = filter !== "all" ? filter : undefined
  const rates = useRates(status)
  const confirm = useConfirm()

  const netById = (id: string) => state.networks.find((n) => n.id === id)
  const rows = state.peers.filter(
    (p) =>
      (filter === "all" || p.network_id === filter) &&
      (!q || `${p.name} ${p.address} ${p.notes}`.toLowerCase().includes(q.toLowerCase())),
  )

  const online = state.peers.filter((p) => peerState(p, status).tone === "on").length
  let rx = 0,
    tx = 0,
    rrx = 0,
    rtx = 0
  for (const v of Object.values(status?.peers ?? {})) {
    rx += v.rx
    tx += v.tx
  }
  for (const v of Object.values(rates)) {
    rrx += v.rx
    rtx += v.tx
  }

  const toggle = useApiMutation((p: Peer) => api("PATCH", `/api/peers/${p.id}`, { enabled: !p.enabled }))
  const rotate = useApiMutation((id: string) => api("POST", `/api/peers/${id}/rotate`), { success: "Keys rotated" })
  const del = useApiMutation((id: string) => api("DELETE", `/api/peers/${id}`), { success: "Peer deleted" })
  const onErr = { onError: (e: Error) => toast.error(e.message) }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat icon={UsersIcon} label="Peers online" value={`${online} / ${state.peers.length}`} />
        <Stat icon={NetworkIcon} label="Networks" value={state.networks.length} />
        <Stat icon={ArrowDownIcon} label="Sent to peers" value={fmtBytes(tx)} sub={`${fmtBytes(rtx)}/s`} />
        <Stat icon={ArrowUpIcon} label="Received from peers" value={fmtBytes(rx)} sub={`${fmtBytes(rrx)}/s`} />
      </div>

      <Card className="gap-0 pb-0">
        <CardHeader className="flex flex-col gap-4 border-b pb-4 lg:flex-row lg:items-center">
          <div className="grid gap-1 lg:mr-auto">
            <CardTitle>Peers</CardTitle>
            <CardDescription>Devices, servers and site gateways connected to this VPS.</CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select value={filter} onValueChange={setFilter}>
              <SelectTrigger className="w-full sm:w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All networks</SelectItem>
                {state.networks.map((n) => (
                  <SelectItem key={n.id} value={n.id}>
                    {n.name} <span className="font-mono text-xs text-muted-foreground">{n.iface}</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="relative flex-1 sm:flex-none">
              <SearchIcon className="absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search…"
                className="w-full pl-8 sm:w-48"
              />
            </div>
            <Button onClick={() => dialogs.open({ networkId })}>
              <PlusIcon /> Add peer
            </Button>
          </div>
        </CardHeader>
        <CardContent className="px-0">
          {rows.length === 0 ? (
            <div className="flex flex-col items-center gap-4 px-6 py-14 text-sm text-muted-foreground">
              <UsersIcon className="size-8 opacity-40" />
              {state.peers.length ? (
                "No peers match."
              ) : (
                <>
                  <span>No peers yet. What do you want to connect?</span>
                  <div className="flex flex-wrap justify-center gap-2">
                    {PEER_TEMPLATES.filter((t) => t.id !== "custom").map((t) => (
                      <Button key={t.id} variant="outline" onClick={() => dialogs.open({ template: t.id, networkId })}>
                        <t.icon /> {t.title}
                      </Button>
                    ))}
                  </div>
                </>
              )}
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="pl-6">Peer</TableHead>
                  <TableHead>Network</TableHead>
                  <TableHead>Address</TableHead>
                  <TableHead>Routing</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Transfer</TableHead>
                  <TableHead className="w-24 pr-6" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((p) => {
                  const n = netById(p.network_id)
                  const s = status?.peers[p.public_key]
                  const st = peerState(p, status)
                  const r = rates[p.public_key]
                  // a phone can scan the config unless it is a router's (those carry wg-quick-only lines)
                  const qr =
                    p.has_private_key && !p.routed_subnets.length && !p.public_prefixes.length && !p.public_ipv4
                  return (
                    <TableRow key={p.id} className={cn(!p.enabled && "opacity-60")}>
                      <TableCell className="pl-6">
                        <div className="font-medium">{p.name}</div>
                        {p.notes && <div className="max-w-56 truncate text-xs text-muted-foreground">{p.notes}</div>}
                      </TableCell>
                      <TableCell>
                        {n?.name} <span className="font-mono text-xs text-muted-foreground">{n?.iface}</span>
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {p.address}
                        {p.address6 && <div className="text-muted-foreground">{p.address6}</div>}
                      </TableCell>
                      <TableCell className="max-w-96 whitespace-normal">
                        <RoutingBadges peer={p} />
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <StatusDot tone={st.tone} />
                          {st.label}
                        </div>
                        {s?.handshake ? (
                          <div className="text-xs text-muted-foreground">
                            {ago(s.handshake, status!.now)}
                            {s.endpoint && <> · {s.endpoint}</>}
                          </div>
                        ) : null}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs tabular-nums">
                        <div>
                          ↓{fmtBytes(s?.tx ?? 0)} ↑{fmtBytes(s?.rx ?? 0)}
                        </div>
                        {r && (r.rx > 0 || r.tx > 0) && (
                          <div className="text-muted-foreground">{fmtBytes(r.tx + r.rx)}/s</div>
                        )}
                      </TableCell>
                      <TableCell className="pr-6">
                        <div className="flex items-center justify-end gap-1">
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                aria-label={`${qr ? "QR code and config" : "Config"} for ${p.name}`}
                                onClick={() => dialogs.showConfig(p.id)}
                              >
                                {qr ? <QrCodeIcon /> : <FileTextIcon />}
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>
                              {qr ? "QR code to scan with the WireGuard app" : "Show config"}
                            </TooltipContent>
                          </Tooltip>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${p.name}`}>
                                <EllipsisIcon />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-44">
                              <DropdownMenuItem onSelect={() => dialogs.showConfig(p.id)}>
                                <QrCodeIcon /> Show config
                              </DropdownMenuItem>
                              <DropdownMenuItem onSelect={() => dialogs.open({ peer: p })}>
                                <PencilIcon /> Edit
                              </DropdownMenuItem>
                              <DropdownMenuItem onSelect={() => toggle.mutate(p, onErr)}>
                                <PowerIcon /> {p.enabled ? "Disable" : "Enable"}
                              </DropdownMenuItem>
                              {p.has_private_key && (
                                <DropdownMenuItem
                                  onSelect={async () => {
                                    if (
                                      await confirm({
                                        title: `Rotate keys for ${p.name}?`,
                                        description:
                                          "New keys are generated. The current config stops working immediately.",
                                        confirm: "Rotate keys",
                                      })
                                    )
                                      rotate.mutate(p.id, { ...onErr, onSuccess: () => dialogs.showConfig(p.id) })
                                  }}
                                >
                                  <KeyRoundIcon /> Rotate keys
                                </DropdownMenuItem>
                              )}
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                variant="destructive"
                                onSelect={async () => {
                                  if (
                                    await confirm({
                                      title: `Delete ${p.name}?`,
                                      description: "The peer is removed from the server and can no longer connect.",
                                      confirm: "Delete",
                                      destructive: true,
                                    })
                                  )
                                    del.mutate(p.id, onErr)
                                }}
                              >
                                <Trash2Icon /> Delete
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
