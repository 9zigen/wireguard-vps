import * as React from "react"
import { ArrowRightIcon, RefreshCwIcon } from "lucide-react"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { api, type AppState, useApiMutation, usePlan } from "@/lib/api"
import { AccessMatrix } from "@/components/access-matrix"
import { EgressBadge } from "@/pages/networks"

function Code({ children }: { children: React.ReactNode }) {
  return (
    <pre className="overflow-x-auto rounded-lg bg-sunk p-3 font-mono text-xs leading-relaxed whitespace-pre">
      {children}
    </pre>
  )
}

export function RoutingPage({ state }: { state: AppState }) {
  const nets = state.networks
  const linked = (a: string, b: string) => state.links.some(([x, y]) => (x === a && y === b) || (x === b && y === a))
  const setLinks = useApiMutation((links: [string, string][]) => api("PUT", "/api/links", { links }))
  const nameOf = (id: string) => nets.find((n) => n.id === id)?.name ?? id
  // A link changes who can reach whom, so say what just changed and keep it one click from undone.
  const toggleLink = (a: string, b: string, on: boolean) => {
    const before = state.links
    const rest = before.filter(([x, y]) => !((x === a && y === b) || (x === b && y === a)))
    const fail = (e: Error) => toast.error(e.message)
    setLinks.mutate(on ? [...rest, [a, b]] : rest, {
      onError: fail,
      onSuccess: () =>
        toast.success(on ? `${nameOf(a)} and ${nameOf(b)} linked` : `${nameOf(a)} and ${nameOf(b)} unlinked`, {
          description: on
            ? "Peers in each network can now reach the other one."
            : "Traffic between them is dropped from now on.",
          duration: 10000,
          action: {
            label: "Undo",
            onClick: () => setLinks.mutate(before, { onError: fail, onSuccess: () => toast.success("Links restored") }),
          },
        }),
    })
  }
  const plan = usePlan()

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <AccessMatrix state={state} />

      <Card tone="sky">
        <CardHeader>
          <CardTitle>Network links</CardTitle>
          <CardDescription>
            Allow traffic between two networks (both directions). Everything not linked is dropped.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {nets.length < 2 ? (
            <p className="text-sm text-muted-foreground">Add a second network to link networks together.</p>
          ) : (
            <Table className="[&_td:first-child]:pl-0 [&_th:first-child]:pl-0">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead />
                  {nets.map((n) => (
                    <TableHead key={n.id} className="text-center">
                      {n.name}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {nets.map((a) => (
                  <TableRow key={a.id} className="hover:bg-transparent">
                    <TableCell className="font-medium">
                      {a.name} <span className="font-mono text-xs text-muted-foreground">{a.cidr}</span>
                    </TableCell>
                    {nets.map((b) => (
                      <TableCell key={b.id} className="text-center">
                        {a.id === b.id ? (
                          <span className="text-muted-foreground">—</span>
                        ) : (
                          <Checkbox
                            className="relative after:absolute after:-inset-3 after:content-['']"
                            aria-label={`Link ${a.name} and ${b.name}`}
                            checked={linked(a.id, b.id)}
                            disabled={setLinks.isPending}
                            onCheckedChange={(v) => toggleLink(a.id, b.id, v === true)}
                          />
                        )}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card tone="mint">
        <CardHeader>
          <CardTitle>Traffic paths</CardTitle>
          <CardDescription>Where traffic from each network can go.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3">
          {nets.map((n) => {
            const others = state.links
              .filter((l) => l.includes(n.id))
              .map((l) => nets.find((x) => x.id === (l[0] === n.id ? l[1] : l[0]))!)
            const reach = new Set([n.id, ...others.map((o) => o.id)])
            const sites = state.peers.filter((p) => p.enabled && p.routed_subnets.length && reach.has(p.network_id))
            const pubs = state.peers.filter(
              (p) => p.enabled && p.network_id === n.id && (p.public_ipv4_resolved || p.public_prefixes.length),
            )
            const offline = state.peers.filter((p) => p.enabled && p.network_id === n.id && p.no_internet)
            return (
              <div
                key={n.id}
                className="flex flex-wrap items-center gap-2 rounded-xl bg-raised p-3 text-sm [&_[data-slot=badge]]:h-auto [&_[data-slot=badge]]:max-w-full [&_[data-slot=badge]]:[overflow-wrap:anywhere] [&_[data-slot=badge]]:whitespace-normal"
              >
                <span className="font-medium">{n.name}</span>
                <span className="font-mono text-xs text-muted-foreground">{n.cidr}</span>
                <ArrowRightIcon className="size-4 text-muted-foreground" />
                <EgressBadge n={n} state={state} />
                {others.map((o) => (
                  <Badge key={o.id} variant="secondary">
                    ↔ {o.name} <span className="font-mono">{o.cidr}</span>
                  </Badge>
                ))}
                {sites.map((p) => (
                  <Badge key={p.id} variant="outline">
                    site {p.name}: <span className="font-mono">{p.routed_subnets.join(", ")}</span>
                  </Badge>
                ))}
                {pubs.map((p) => (
                  <Badge key={p.id} variant="public">
                    public → {p.name}:{" "}
                    <span className="font-mono">
                      {[p.public_ipv4_resolved, ...p.public_prefixes].filter(Boolean).join(", ")}
                    </span>
                  </Badge>
                ))}
                {offline.length > 0 && (
                  <Badge variant="outline">no internet: {offline.map((p) => p.name).join(", ")}</Badge>
                )}
                {n.isolate && <Badge variant="outline">peer ↔ peer blocked</Badge>}
              </div>
            )
          })}
        </CardContent>
      </Card>

      <Card tone="stone">
        <CardHeader>
          <CardTitle>Applied plan</CardTitle>
          <CardDescription>
            Exactly what wgdash runs on the host (keys redacted). WAN interface:{" "}
            <span className="font-mono text-foreground">{plan.data?.wan || "(none)"}</span>
          </CardDescription>
          <CardAction>
            <Button variant="outline" size="sm" onClick={() => plan.refetch()} disabled={plan.isFetching}>
              <RefreshCwIcon className={plan.isFetching ? "animate-spin" : ""} /> Refresh
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent>
          {plan.data && (
            <Tabs defaultValue="interfaces">
              <TabsList>
                <TabsTrigger value="interfaces">Interfaces</TabsTrigger>
                <TabsTrigger value="routes">Routes &amp; rules</TabsTrigger>
                <TabsTrigger value="nft">nftables</TabsTrigger>
              </TabsList>
              <TabsContent value="interfaces" className="grid gap-4 pt-2">
                {plan.data.interfaces.map((i) => (
                  <div key={i.iface} className="grid gap-2">
                    <div className="font-mono text-sm font-medium">{i.iface}</div>
                    <Code>{i.commands.join("\n")}</Code>
                    <details className="text-sm">
                      <summary className="cursor-pointer text-muted-foreground">WireGuard config</summary>
                      <div className="pt-2">
                        <Code>{i.conf}</Code>
                      </div>
                    </details>
                  </div>
                ))}
              </TabsContent>
              <TabsContent value="routes" className="pt-2">
                <Code>{plan.data.routes.join("\n") || "# none – no site subnets or exit peers"}</Code>
              </TabsContent>
              <TabsContent value="nft" className="pt-2">
                <Code>{plan.data.nft}</Code>
              </TabsContent>
            </Tabs>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
