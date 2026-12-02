import * as React from "react"
import { QRCodeSVG } from "qrcode.react"
import {
  ArrowLeftIcon,
  CopyIcon,
  DownloadIcon,
  GlobeIcon,
  HouseIcon,
  LockIcon,
  SettingsIcon,
  WaypointsIcon,
  type LucideIcon,
} from "lucide-react"
import { toast } from "sonner"

import { useConfirm } from "@/components/confirm"
import { Field, SwitchRow } from "@/components/field"
import { MikroTikExport } from "@/components/mikrotik-export"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { CodeBlock } from "@/components/ui/code-block"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { api, type AppState, type Peer, type Routing, useApiMutation } from "@/lib/api"
import { toList } from "@/lib/format"
import { defaultNetworkFor, isV6, PEER_TEMPLATES, type PeerTemplate, type PeerTemplateId } from "@/lib/templates"
import { cn } from "@/lib/utils"

// ----------------------------------------------------------------------------- context

type OpenOpts = { peer?: Peer; template?: PeerTemplateId; networkId?: string }
type Ctx = { open: (o?: OpenOpts) => void; showConfig: (peerId: string) => void }
const PeerDialogContext = React.createContext<Ctx>({ open: () => {}, showConfig: () => {} })
export const usePeerDialogs = () => React.useContext(PeerDialogContext)

export function PeerDialogProvider({ state, children }: { state: AppState; children: React.ReactNode }) {
  const [editing, setEditing] = React.useState<OpenOpts | null>(null)
  const [conf, setConf] = React.useState<string | null>(null)
  const ctx = React.useMemo<Ctx>(() => ({ open: (o = {}) => setEditing(o), showConfig: setConf }), [])
  return (
    <PeerDialogContext.Provider value={ctx}>
      {children}
      {editing && (
        <PeerDialog
          key={editing.peer?.id ?? "new"}
          state={state}
          opts={editing}
          onClose={() => setEditing(null)}
          onCreated={(id) => setConf(id)}
        />
      )}
      {conf && (
        <ConfigDialog peer={state.peers.find((p) => p.id === conf)} state={state} onClose={() => setConf(null)} />
      )}
    </PeerDialogContext.Provider>
  )
}

// ----------------------------------------------------------------------------- layout helpers

function Section({
  icon: Icon,
  title,
  description,
  action,
  children,
  muted,
}: {
  icon: LucideIcon
  title: string
  description?: React.ReactNode
  action?: React.ReactNode
  children?: React.ReactNode
  muted?: boolean
}) {
  return (
    <section className={cn("grid gap-4 rounded-xl border p-4", muted && "bg-muted/30")}>
      <div className="flex items-start gap-3">
        <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
          <Icon className="size-4" />
        </div>
        <div className="grid flex-1 gap-0.5">
          <h3 className="text-sm leading-8 font-semibold">{title}</h3>
          {description && <p className="-mt-1.5 text-xs leading-relaxed text-muted-foreground">{description}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}

/** The peer that already receives the VPS primary public IPv4 (other than `except`), if any. */
function primaryIPv4Holder(state: AppState, except?: string) {
  return state.peers.find(
    (p) =>
      p.id !== except && !!p.public_ipv4 && (p.public_ipv4 === "auto" || p.public_ipv4 === state.settings.wan_addr4),
  )
}

function TemplatePicker({ onPick, ipv4Holder }: { onPick: (t: PeerTemplate) => void; ipv4Holder?: string }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {PEER_TEMPLATES.map((t) => (
        <button
          key={t.id}
          type="button"
          onClick={() => onPick(t)}
          className={cn(
            "group flex items-start gap-3 rounded-xl border p-4 text-left transition-colors outline-none hover:border-primary/50 hover:bg-accent/50 focus-visible:ring-[3px] focus-visible:ring-ring/50",
            t.id === "custom" && "sm:col-span-2",
          )}
        >
          <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/5 text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
            <t.icon className="size-4.5" />
          </div>
          <div className="grid gap-1">
            <span className="text-sm font-semibold">{t.title}</span>
            <span className="text-xs leading-relaxed text-muted-foreground">{t.description}</span>
            {t.id === "home" && ipv4Holder && (
              <span className="text-xs leading-relaxed text-warning-text">
                The public IPv4 already goes to {ipv4Holder}, so this starts with forwarding off.
              </span>
            )}
          </div>
        </button>
      ))}
    </div>
  )
}

// ----------------------------------------------------------------------------- peer dialog

const routingHelp: Record<Routing, string> = {
  full: "All traffic (0.0.0.0/0, ::/0) goes through the VPN.",
  split: "Only the private networks, linked networks, site LANs and public prefixes go through the tunnel.",
  custom: "The client's AllowedIPs are exactly the prefixes you enter.",
}

function PeerDialog({
  state,
  opts,
  onClose,
  onCreated,
}: {
  state: AppState
  opts: OpenOpts
  onClose: () => void
  onCreated: (id: string) => void
}) {
  const peer = opts.peer ?? null
  const initialTemplate = PEER_TEMPLATES.find((t) => t.id === opts.template)
  const [step, setStep] = React.useState<"pick" | "form">(peer || initialTemplate ? "form" : "pick")
  const [template, setTemplate] = React.useState<PeerTemplate | undefined>(initialTemplate)

  const confirm = useConfirm()
  // only one peer can receive an address; the server rejects a second one
  const ipv4Holder = primaryIPv4Holder(state, peer?.id)

  const fromTemplate = (t?: PeerTemplate) => ({
    name: peer?.name ?? "",
    network_id: peer?.network_id ?? defaultNetworkFor(state, t, opts.networkId),
    routing: (peer?.routing ?? t?.values.routing ?? "full") as Routing,
    no_internet: peer?.no_internet ?? t?.values.no_internet ?? false,
    client_allowed_ips: peer?.client_allowed_ips.join(", ") ?? "",
    routed_subnets: peer?.routed_subnets.join(", ") ?? "",
    site_nat: peer?.site_nat ?? t?.values.site_nat ?? true,
    public_ipv4: peer?.public_ipv4 ?? (ipv4Holder ? "" : (t?.values.public_ipv4 ?? "")),
    public_prefixes: peer?.public_prefixes.join(", ") ?? "",
    keepalive: String(peer?.keepalive ?? t?.values.keepalive ?? 25),
    dns: peer?.dns ?? "",
    notes: peer?.notes ?? "",
    public_key: "",
  })
  const [f, setF] = React.useState(() => fromTemplate(initialTemplate))
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }))
  const [err, setErr] = React.useState("")

  const net = state.networks.find((n) => n.id === f.network_id)
  const exitPeer = net?.egress === "peer" ? state.peers.find((p) => p.id === net.exit_peer_id) : undefined
  const isExit = !!peer?.is_exit
  const netHasInternet = net?.egress !== "none"
  const publicOn = f.public_ipv4 !== "" || toList(f.public_prefixes).length > 0
  const publicAllowed = net?.egress === "nat" && !isExit
  const internetOn = !f.no_internet && netHasInternet
  const fullBlocked = !internetOn || isExit
  const lanSubnets = toList(f.routed_subnets)
  const wan4 = state.settings.wan_addrs.filter((a) => !isV6(a)).map((a) => a.split("/")[0])
  const wan6 = state.settings.wan_addrs.filter(isV6)

  // keep the form consistent with the rules the server enforces
  const setInternet = (on: boolean) =>
    setF((x) => ({
      ...x,
      no_internet: !on,
      routing: !on && x.routing === "full" ? "split" : x.routing,
      public_ipv4: on ? x.public_ipv4 : "",
      public_prefixes: on ? x.public_prefixes : "",
    }))
  const setPublic4 = (on: boolean) =>
    setF((x) => ({
      ...x,
      public_ipv4: on ? "auto" : "",
      ...(on ? { routing: "full" as Routing, no_internet: false } : {}),
    }))
  const setPrefixes = (v: string) =>
    setF((x) => ({
      ...x,
      public_prefixes: v,
      ...(toList(v).length ? { routing: "full" as Routing, no_internet: false } : {}),
    }))

  const save = useApiMutation(
    () => {
      const body = {
        name: f.name,
        network_id: f.network_id,
        routing: f.routing,
        no_internet: f.no_internet,
        client_allowed_ips: toList(f.client_allowed_ips),
        routed_subnets: lanSubnets,
        site_nat: f.site_nat,
        public_ipv4: publicAllowed ? f.public_ipv4 : "",
        public_prefixes: publicAllowed ? toList(f.public_prefixes) : [],
        keepalive: Number(f.keepalive) || 0,
        dns: f.dns,
        notes: f.notes,
        ...(peer ? {} : { public_key: f.public_key }),
      }
      return peer ? api("PATCH", `/api/peers/${peer.id}`, body) : api("POST", "/api/peers", body)
    },
    {
      success: peer ? "Peer saved" : "Peer created",
      onSuccess: (r) => {
        onClose()
        if (!peer && r.id) onCreated(r.id)
      },
    },
  )

  // Forwarding a public address is the one change here that exposes a peer to the internet:
  // ask before it is saved, and say exactly what will be reachable.
  const submit = async () => {
    setErr("")
    const pub4 = publicAllowed ? f.public_ipv4 : ""
    const prefixes = publicAllowed ? toList(f.public_prefixes) : []
    const newPrefixes = prefixes.filter((p) => !peer?.public_prefixes.includes(p))
    const pub4Changed = pub4 !== "" && pub4 !== (peer?.public_ipv4 ?? "")
    if (pub4Changed || newPrefixes.length > 0) {
      const addr = pub4 === "auto" ? state.settings.wan_addr4 || "the VPS public IPv4" : pub4
      const who = f.name.trim() || "this peer"
      const kept = [
        ...state.settings.keep_tcp.map((p) => `tcp/${p}`),
        ...state.settings.keep_udp.map((p) => `udp/${p}`),
      ]
      const ok = await confirm({
        title: pub4Changed ? `Forward ${addr} to ${who}?` : `Route public prefixes to ${who}?`,
        description: (
          <span className="grid gap-2">
            {pub4Changed && (
              <span>
                Every inbound connection to <span className="font-mono text-foreground">{addr}</span> will reach {who}{" "}
                instead of the VPS, and its outbound traffic will leave from that address.{" "}
                {kept.length > 0 ? (
                  <>
                    Only these ports stay on the VPS:{" "}
                    <span className="font-mono text-foreground">{kept.join(", ")}</span>.
                  </>
                ) : (
                  "No ports stay on the VPS."
                )}
              </span>
            )}
            {newPrefixes.length > 0 && (
              <span>
                <span className="font-mono text-foreground">{newPrefixes.join(", ")}</span> will be routed to {who}{" "}
                without NAT, and the internet can open connections to every address in{" "}
                {newPrefixes.length > 1 ? "those prefixes" : "that prefix"}.
              </span>
            )}
            <span>You can turn this off again by editing the peer.</span>
          </span>
        ),
        confirm: pub4Changed ? "Forward the address" : "Route the prefixes",
      })
      if (!ok) return
    }
    save.mutate(undefined, { onError: (e) => setErr(e.message) })
  }

  const lanSection = (
    <Section
      icon={HouseIcon}
      title="LAN behind this peer"
      description="For routers and site gateways: subnets the VPS routes to this peer and shares with every peer that can reach it."
    >
      <Textarea
        className="min-h-12 font-mono text-xs"
        value={f.routed_subnets}
        onChange={(e) => set("routed_subnets", e.target.value)}
        placeholder="192.168.1.0/24, fd00:1::/64"
      />
      {lanSubnets.length > 0 && (
        <div className="grid gap-2">
          <ToggleGroup
            type="single"
            variant="outline"
            value={f.site_nat ? "nat" : "routed"}
            onValueChange={(v) => v && set("site_nat", v === "nat")}
            className="w-full"
          >
            <ToggleGroupItem value="routed">Routed (transparent)</ToggleGroupItem>
            <ToggleGroupItem value="nat">Masquerade (NAT)</ToggleGroupItem>
          </ToggleGroup>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {f.site_nat
              ? "VPN traffic enters the LAN as this peer's own address – works anywhere, but LAN devices don't see real source IPs."
              : "Devices on both sides see each other's real addresses. This peer must be the LAN's router, or the LAN router needs routes to the remote subnets via this peer."}
          </p>
        </div>
      )}
    </Section>
  )
  const lanFirst = template?.id === "home" || template?.id === "site" || !!peer?.routed_subnets.length

  const egressText =
    net?.egress === "nat"
      ? `Exits from the VPS (${state.settings.wan_iface || state.settings.wan_detected || "WAN"}).`
      : net?.egress === "peer"
        ? `Exits through the exit peer ${exitPeer?.name ?? ""}.`
        : `The network “${net?.name}” has no internet egress.`

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[94vh] gap-5 overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {step === "form" && !peer && (
              <Button
                variant="ghost"
                size="icon-sm"
                className="-ml-2"
                onClick={() => setStep("pick")}
                aria-label="Back"
              >
                <ArrowLeftIcon />
              </Button>
            )}
            {peer
              ? `Edit ${peer.name}`
              : step === "pick"
                ? "What are you connecting?"
                : template && template.id !== "custom"
                  ? `New ${template.title}`
                  : "Add peer"}
          </DialogTitle>
          <DialogDescription>
            {peer
              ? "Changes apply immediately. Routing changes require the client to re-import its config."
              : step === "pick"
                ? "Pick a role to start from – everything stays editable."
                : template?.description}
          </DialogDescription>
        </DialogHeader>

        {step === "pick" ? (
          <TemplatePicker
            ipv4Holder={ipv4Holder?.name}
            onPick={(t) => {
              setTemplate(t)
              setF(fromTemplate(t))
              setStep("form")
            }}
          />
        ) : (
          <form
            id="peer-form"
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault()
              void submit()
            }}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Name" htmlFor="p-name">
                <Input
                  id="p-name"
                  value={f.name}
                  onChange={(e) => set("name", e.target.value)}
                  required
                  maxLength={64}
                  autoFocus
                  placeholder={template?.id === "home" ? "home-router" : template?.id === "site" ? "office" : "phone"}
                />
              </Field>
              <Field label="Network">
                <Select value={f.network_id} onValueChange={(v) => set("network_id", v)}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Choose…" />
                  </SelectTrigger>
                  <SelectContent>
                    {state.networks.map((n) => (
                      <SelectItem key={n.id} value={n.id}>
                        {n.name}
                        <span className="text-xs text-muted-foreground">
                          {n.egress === "nat"
                            ? "internet via VPS"
                            : n.egress === "peer"
                              ? "via exit peer"
                              : "no internet"}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </div>

            {lanFirst && lanSection}

            {/* ---------------------------------------------------------- internet & routing */}
            <Section
              icon={WaypointsIcon}
              title="Internet & routing"
              description={egressText}
              action={
                <Switch
                  aria-label="Internet through the VPN"
                  checked={internetOn}
                  disabled={!netHasInternet || isExit}
                  onCheckedChange={setInternet}
                />
              }
            >
              <div className="grid gap-2">
                <ToggleGroup
                  type="single"
                  variant="outline"
                  value={fullBlocked && f.routing === "full" ? "split" : f.routing}
                  onValueChange={(v) => v && set("routing", v as Routing)}
                  className="w-full"
                  disabled={publicOn && publicAllowed}
                >
                  <ToggleGroupItem value="full" disabled={fullBlocked}>
                    Full tunnel
                  </ToggleGroupItem>
                  <ToggleGroupItem value="split">Split tunnel</ToggleGroupItem>
                  <ToggleGroupItem value="custom">Custom</ToggleGroupItem>
                </ToggleGroup>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {isExit
                    ? "This peer is the network's exit node, so it always uses split routing."
                    : publicOn && publicAllowed
                      ? "Locked to full tunnel: replies to inbound traffic on the public IP must return through the VPS."
                      : fullBlocked
                        ? "No internet through the VPN – the client keeps using its own connection for the internet and only private networks go through the tunnel."
                        : routingHelp[f.routing]}
                </p>
              </div>
              {f.routing !== "full" && (
                <Field label={f.routing === "custom" ? "AllowedIPs" : "Extra AllowedIPs (optional)"}>
                  <Textarea
                    className="min-h-12 font-mono text-xs"
                    value={f.client_allowed_ips}
                    onChange={(e) => set("client_allowed_ips", e.target.value)}
                    placeholder="192.168.50.0/24, 10.0.0.0/8"
                  />
                </Field>
              )}
            </Section>

            {!lanFirst && lanSection}

            {/* ---------------------------------------------------------- public IP */}
            <Section
              icon={GlobeIcon}
              title="Public IP passthrough"
              muted={!publicAllowed}
              description={
                publicAllowed
                  ? "Give this peer the VPS's public addresses – like a static IP line delivered to your home."
                  : isExit
                    ? "Not available for exit nodes."
                    : "Only available in networks with VPS NAT egress."
              }
            >
              {publicAllowed && (
                <>
                  <SwitchRow
                    title="Forward the VPS public IPv4"
                    description={
                      <>
                        All inbound traffic to this address goes to the peer, and its outbound traffic leaves from it.
                        Stays on the VPS:{" "}
                        <span className="font-mono">
                          {[
                            ...state.settings.keep_tcp.map((p) => `tcp/${p}`),
                            ...state.settings.keep_udp.map((p) => `udp/${p}`),
                          ].join(", ") || "nothing"}
                        </span>
                        .
                      </>
                    }
                  >
                    <Switch
                      checked={f.public_ipv4 !== ""}
                      onCheckedChange={setPublic4}
                      disabled={!!ipv4Holder && wan4.length <= 1 && f.public_ipv4 === ""}
                    />
                  </SwitchRow>
                  {ipv4Holder && wan4.length <= 1 && (
                    <p className="-mt-2 text-xs leading-relaxed text-warning-text">
                      {state.settings.wan_addr4 || "The public IPv4"} is already forwarded to {ipv4Holder.name}. Turn it
                      off there first – an address can only go to one peer.
                    </p>
                  )}
                  {f.public_ipv4 !== "" && wan4.length > 1 && (
                    <Field label="Address">
                      <Select value={f.public_ipv4} onValueChange={(v) => set("public_ipv4", v)}>
                        <SelectTrigger className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="auto">Primary ({state.settings.wan_addr4 || "none"})</SelectItem>
                          {wan4.map((a) => (
                            <SelectItem key={a} value={a}>
                              {a}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </Field>
                  )}
                  {f.public_ipv4 === "auto" && wan4.length <= 1 && (
                    <p className="-mt-2 text-xs text-muted-foreground">
                      Forwarding <span className="font-mono text-foreground">{state.settings.wan_addr4 || "—"}</span>
                    </p>
                  )}
                  <Field
                    label="Routed public prefixes (IPv6, or extra IPv4)"
                    hint={
                      <>
                        Routed without NAT; inbound connections allowed. Use a prefix your provider <b>routes</b> to the
                        VPS (e.g. a /56 or /48), then delegate it to your LAN on the router.
                        {wan6.length > 0 && (
                          <>
                            {" "}
                            On-link on the VPS: <span className="font-mono">{wan6.join(", ")}</span>.
                          </>
                        )}
                      </>
                    }
                  >
                    <Textarea
                      className="min-h-12 font-mono text-xs"
                      value={f.public_prefixes}
                      onChange={(e) => setPrefixes(e.target.value)}
                      placeholder="2001:db8:42::/56"
                    />
                  </Field>
                </>
              )}
            </Section>

            {/* ---------------------------------------------------------- advanced */}
            <Section icon={SettingsIcon} title="Advanced">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Persistent keepalive (s)" hint="0 disables. 25 keeps NAT mappings open.">
                  <Input
                    type="number"
                    min={0}
                    max={3600}
                    value={f.keepalive}
                    onChange={(e) => set("keepalive", e.target.value)}
                  />
                </Field>
                <Field label="DNS override" hint="Empty uses the network or server default.">
                  <Input value={f.dns} onChange={(e) => set("dns", e.target.value)} placeholder="1.1.1.1" />
                </Field>
              </div>
              {!peer && (
                <Field
                  label="Public key (optional)"
                  hint="Bring your own key – the private key never leaves the device."
                >
                  <Input
                    className="font-mono text-xs"
                    value={f.public_key}
                    onChange={(e) => set("public_key", e.target.value)}
                    placeholder="leave empty to generate a key pair"
                  />
                </Field>
              )}
              <Field label="Notes">
                <Input value={f.notes} onChange={(e) => set("notes", e.target.value)} maxLength={500} />
              </Field>
              {peer && (
                <div className="grid gap-1 rounded-lg bg-muted/50 p-3 text-xs">
                  <div>
                    <span className="text-muted-foreground">Server AllowedIPs: </span>
                    <span className="font-mono">{peer.server_allowed_ips.join(", ")}</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Client AllowedIPs: </span>
                    <span className="font-mono">{peer.client_allowed_ips_effective.join(", ")}</span>
                  </div>
                </div>
              )}
            </Section>

            {err && (
              <Alert variant="destructive">
                <AlertDescription>{err}</AlertDescription>
              </Alert>
            )}
          </form>
        )}

        {step === "form" && (
          <DialogFooter>
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" form="peer-form" disabled={save.isPending}>
              {peer ? "Save" : "Create peer"}
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  )
}

// ----------------------------------------------------------------------------- config dialog

function ConfigDialog({ peer, state, onClose }: { peer?: Peer; state?: AppState; onClose: () => void }) {
  const [conf, setConf] = React.useState<string | null>(null)
  const router = !!peer && (peer.routed_subnets.length > 0 || peer.public_prefixes.length > 0 || !!peer.public_ipv4)
  const [tab, setTab] = React.useState(router ? "mikrotik" : "conf")
  React.useEffect(() => {
    if (peer) api<string>("GET", `/api/peers/${peer.id}/config`).then(setConf, (e) => toast.error(e.message))
  }, [peer])
  if (!peer) return null
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[94vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{peer.name}</DialogTitle>
          <DialogDescription>
            {router
              ? "Set up the router – as a RouterOS script for MikroTik, or a standard WireGuard config."
              : peer.has_private_key
                ? "Scan with the WireGuard app, or download the config file."
                : "Import into the device's WireGuard client."}
          </DialogDescription>
        </DialogHeader>
        {!peer.has_private_key && (
          <Alert variant="warning">
            <AlertDescription>
              This peer brought its own key – replace the private key placeholder with the device's private key.
            </AlertDescription>
          </Alert>
        )}
        {(peer.public_ipv4_resolved || peer.public_prefixes.length > 0) && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <LockIcon className="size-4 text-muted-foreground" />
            <span className="text-muted-foreground">Public addresses:</span>
            {peer.public_ipv4_resolved && (
              <Badge variant="public" className="font-mono">
                {peer.public_ipv4_resolved}
              </Badge>
            )}
            {peer.public_prefixes.map((p) => (
              <Badge key={p} variant="public" className="font-mono">
                {p}
              </Badge>
            ))}
          </div>
        )}
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList>
            <TabsTrigger value="conf">WireGuard config</TabsTrigger>
            <TabsTrigger value="mikrotik">MikroTik</TabsTrigger>
          </TabsList>
          <TabsContent value="conf" className="grid gap-4 pt-2">
            {conf && peer.has_private_key && !router ? (
              <div className="grid items-start gap-4 sm:grid-cols-[auto_minmax(0,1fr)]">
                <div className="mx-auto rounded-xl bg-white p-3">
                  <QRCodeSVG value={conf} size={200} level="M" />
                </div>
                <CodeBlock text={conf} className="max-h-64 sm:max-h-80" />
              </div>
            ) : (
              <CodeBlock text={conf ?? "Loading…"} className="max-h-80" />
            )}
            {router && (
              <p className="text-xs text-muted-foreground">
                Includes <span className="font-mono">PostUp</span> forwarding rules for Linux/wg-quick. On OpenWrt,
                route all traffic through the interface and delegate the public IPv6 prefix to the LAN.
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                onClick={() => {
                  if (conf) navigator.clipboard.writeText(conf).then(() => toast.success("Copied to clipboard"))
                }}
              >
                <CopyIcon /> Copy
              </Button>
              <Button asChild>
                <a href={`/api/peers/${peer.id}/config?download=1`}>
                  <DownloadIcon /> Download .conf
                </a>
              </Button>
            </div>
          </TabsContent>
          <TabsContent value="mikrotik" className="pt-2">
            <MikroTikExport peer={peer} networkCidr={state?.networks.find((n) => n.id === peer.network_id)?.cidr} />
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  )
}
