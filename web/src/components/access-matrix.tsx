import { CheckIcon, GlobeIcon, MinusIcon } from "lucide-react"

import { InternetBadge } from "@/components/peer-badges"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import type { AppState } from "@/lib/api"
import { cn } from "@/lib/utils"

/** Who can open connections to whom, where each peer's internet goes, and what is public. */
export function AccessMatrix({ state }: { state: AppState }) {
  const peers = state.peers.filter((p) => p.enabled)
  const net = (id: string) => state.networks.find((n) => n.id === id)
  if (!peers.length) return null
  return (
    <Card>
      <CardHeader>
        <CardTitle>Access matrix</CardTitle>
        <CardDescription>
          Computed from the current rules: which peer (row) can open connections to which peer (column), how each one
          reaches the internet, and what the internet can reach.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Table className="[&_td:first-child]:pl-0 [&_th:first-child]:pl-0">
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>From ↓ / to →</TableHead>
              {peers.map((p) => (
                <TableHead key={p.id} className="w-10 px-1 text-center">
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span className="inline-block max-w-16 cursor-default truncate align-middle text-xs">
                        {p.name}
                      </span>
                    </TooltipTrigger>
                    <TooltipContent>
                      {p.name} · {p.address}
                    </TooltipContent>
                  </Tooltip>
                </TableHead>
              ))}
              <TableHead className="border-l border-foreground/[0.07] pl-4">Internet</TableHead>
              <TableHead>Reachable from internet</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {peers.map((a, i) => {
              const newNet = i === 0 || peers[i - 1].network_id !== a.network_id
              return (
                <TableRow key={a.id} className={cn(newNet && i > 0 && "border-t-2 border-t-foreground/[0.12]")}>
                  <TableCell>
                    <div className="font-medium">{a.name}</div>
                    <div className="text-xs text-muted-foreground">{net(a.network_id)?.name}</div>
                  </TableCell>
                  {peers.map((b) => (
                    <TableCell key={b.id} className="px-1 text-center">
                      {a.id === b.id ? (
                        <span className="text-muted-foreground/40">·</span>
                      ) : a.reaches.includes(b.id) ? (
                        <CheckIcon
                          className="mx-auto size-4 text-success-text"
                          aria-label={`${a.name} reaches ${b.name}`}
                        />
                      ) : (
                        <MinusIcon
                          className="mx-auto size-4 text-muted-foreground/30"
                          aria-label={`${a.name} cannot reach ${b.name}`}
                        />
                      )}
                    </TableCell>
                  ))}
                  <TableCell className="border-l border-foreground/[0.07] pl-4">
                    <InternetBadge peer={a} state={state} />
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1">
                      {a.public_ipv4_resolved && (
                        <Badge variant="public" className="font-mono">
                          <GlobeIcon /> {a.public_ipv4_resolved}
                        </Badge>
                      )}
                      {a.public_prefixes.map((pp) => (
                        <Badge key={pp} variant="public" className="font-mono">
                          <GlobeIcon /> {pp}
                        </Badge>
                      ))}
                      {!a.public_ipv4_resolved && !a.public_prefixes.length && (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  )
}
