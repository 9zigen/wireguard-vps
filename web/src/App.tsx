import * as React from "react"
import { useQueryClient } from "@tanstack/react-query"
import {
  LaptopIcon,
  LockIcon,
  ServerCogIcon,
  LogOutIcon,
  MoonIcon,
  NetworkIcon,
  RefreshCwIcon,
  RouteIcon,
  SettingsIcon,
  ShieldCheckIcon,
  SunIcon,
  TriangleAlertIcon,
  UsersIcon,
} from "lucide-react"
import { toast } from "sonner"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { useTheme } from "@/hooks/use-theme"
import { api, ApiError, useApiMutation, useAppState, useStatus } from "@/lib/api"
import { PeerDialogProvider } from "@/components/peer-dialog"
import { ReleaseNotesProvider, UpdateBanner, UpdatePill } from "@/components/update-notice"
import { LoginPage } from "@/pages/login"
import { NetworksPage } from "@/pages/networks"
import { PeersPage } from "@/pages/peers"
import { RoutingPage } from "@/pages/routing"
import { HostPage } from "@/pages/host"
import { SecurityPage } from "@/pages/security"
import { SettingsPage } from "@/pages/settings"

const TABS = [
  { id: "peers", label: "Peers", icon: UsersIcon },
  { id: "networks", label: "Networks", icon: NetworkIcon },
  { id: "routing", label: "Routing", icon: RouteIcon },
  { id: "security", label: "Security", icon: LockIcon },
  { id: "host", label: "Host", icon: ServerCogIcon },
  { id: "settings", label: "Settings", icon: SettingsIcon },
] as const

function useHashTab() {
  const read = () => {
    const h = location.hash.slice(1)
    return TABS.some((t) => t.id === h) ? h : "peers"
  }
  const [tab, setTab] = React.useState(read)
  React.useEffect(() => {
    const on = () => setTab(read())
    window.addEventListener("hashchange", on)
    return () => window.removeEventListener("hashchange", on)
  }, [])
  // each tab keeps its own scroll position instead of inheriting the previous tab's
  const scroll = React.useRef<Record<string, number>>({})
  const current = React.useRef(tab)
  React.useLayoutEffect(() => {
    if (current.current === tab) return
    current.current = tab
    const top = scroll.current[tab] ?? 0
    window.scrollTo({ top, behavior: "instant" })
    if (window.scrollY >= top - 1) return
    // The tab may still be loading and too short to reach its old position: keep restoring it
    // while it grows, for a moment, unless the user scrolls first.
    const ro = new ResizeObserver(() => {
      window.scrollTo({ top, behavior: "instant" })
      if (window.scrollY >= top - 1) stop()
    })
    const stop = () => {
      ro.disconnect()
      clearTimeout(timer)
      for (const e of ["wheel", "touchstart", "keydown"]) window.removeEventListener(e, stop)
    }
    const timer = setTimeout(stop, 1500)
    for (const e of ["wheel", "touchstart", "keydown"]) window.addEventListener(e, stop, { passive: true })
    ro.observe(document.body)
    return stop
  }, [tab])
  const go = (t: string) => {
    scroll.current[current.current] = window.scrollY
    location.hash = t
  }
  return [tab, go] as const
}

function ThemeMenu() {
  const { setTheme, resolved } = useTheme()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label="Theme">
          {resolved === "dark" ? <MoonIcon /> : <SunIcon />}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => setTheme("light")}>
          <SunIcon /> Light
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => setTheme("dark")}>
          <MoonIcon /> Dark
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => setTheme("system")}>
          <LaptopIcon /> System
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export default function App() {
  const state = useAppState()
  const unauthorized = state.error instanceof ApiError && state.error.status === 401
  const status = useStatus(!!state.data && !unauthorized)
  const [tab, setTab] = useHashTab()
  const qc = useQueryClient()
  const reapply = useApiMutation(() => api("POST", "/api/apply"), { success: "Configuration applied" })

  if (unauthorized) return <LoginPage />
  if (state.error) {
    return (
      <div className="mx-auto max-w-md p-8">
        <Alert variant="destructive">
          <TriangleAlertIcon />
          <AlertTitle>Cannot reach wgdash</AlertTitle>
          <AlertDescription>{state.error.message}</AlertDescription>
        </Alert>
      </div>
    )
  }
  if (!state.data) return null
  const s = state.data
  const live = !status.isError

  return (
    <ReleaseNotesProvider update={s.update}>
      <PeerDialogProvider state={s}>
        <div className="min-h-svh">
          <Tabs value={tab} onValueChange={setTab} className="gap-0">
            <header className="sticky top-0 z-40 border-b bg-background/80 backdrop-blur">
              <div className="mx-auto flex h-14 w-full max-w-7xl items-center gap-4 px-4">
                <div className="flex items-center gap-2 font-semibold">
                  <div className="flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
                    <ShieldCheckIcon className="size-4" />
                  </div>
                  wgdash
                </div>
                <TabsList className="hidden lg:inline-flex">
                  {TABS.map((t) => (
                    <TabsTrigger key={t.id} value={t.id} className="px-3">
                      <t.icon /> {t.label}
                    </TabsTrigger>
                  ))}
                </TabsList>
                <div className="ml-auto flex items-center gap-1">
                  <UpdatePill update={s.update} />
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span className="mr-2 hidden items-center gap-2 text-xs text-muted-foreground sm:flex">
                        <span className={`size-2 rounded-full ${live ? "bg-success" : "bg-destructive"}`} />
                        {live ? "Live" : "Offline"}
                      </span>
                    </TooltipTrigger>
                    <TooltipContent>Peer status refreshes every 5 seconds</TooltipContent>
                  </Tooltip>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Re-apply configuration"
                        onClick={() => reapply.mutate(undefined, { onError: (e) => toast.error(e.message) })}
                      >
                        <RefreshCwIcon className={reapply.isPending ? "animate-spin" : ""} />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>Re-apply configuration to the host</TooltipContent>
                  </Tooltip>
                  <ThemeMenu />
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Sign out"
                        onClick={async () => {
                          await api("POST", "/api/logout")
                          qc.clear()
                          qc.invalidateQueries()
                        }}
                      >
                        <LogOutIcon />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>Sign out</TooltipContent>
                  </Tooltip>
                </div>
              </div>
              <div className="mx-auto w-full max-w-7xl px-4 pb-2 lg:hidden">
                <TabsList className="w-full">
                  {TABS.map((t) => (
                    <TabsTrigger key={t.id} value={t.id}>
                      <t.icon /> <span className="sr-only sm:not-sr-only">{t.label}</span>
                    </TabsTrigger>
                  ))}
                </TabsList>
              </div>
            </header>

            <main className="mx-auto grid w-full max-w-7xl grid-cols-[minmax(0,1fr)] gap-4 px-4 py-6">
              {s.dry_run && (
                <Alert variant="warning">
                  <TriangleAlertIcon />
                  <AlertTitle>Dry-run mode</AlertTitle>
                  <AlertDescription>Nothing is applied to the host (WGDASH_DRY_RUN=1).</AlertDescription>
                </Alert>
              )}
              <UpdateBanner update={s.update} />
              {!s.settings.endpoint && (
                <Alert variant="warning">
                  <TriangleAlertIcon />
                  <AlertTitle>No public endpoint set</AlertTitle>
                  <AlertDescription>
                    <p>
                      Client configs point at a placeholder.{" "}
                      <button className="link" onClick={() => setTab("settings")}>
                        Set it in Settings
                      </button>
                      .
                    </p>
                  </AlertDescription>
                </Alert>
              )}
              {s.warnings.length > 0 && (
                <Alert variant="warning">
                  <TriangleAlertIcon />
                  <AlertTitle>Check your setup</AlertTitle>
                  <AlertDescription>
                    {s.warnings.map((w, i) => (
                      <p key={i}>{w}</p>
                    ))}
                  </AlertDescription>
                </Alert>
              )}
              {s.last_apply.errors.length > 0 && (
                <Alert variant="destructive">
                  <TriangleAlertIcon />
                  <AlertTitle>The last apply had errors</AlertTitle>
                  <AlertDescription>
                    {s.last_apply.errors.map((e, i) => (
                      <p key={i} className="font-mono text-xs">
                        {e}
                      </p>
                    ))}
                  </AlertDescription>
                </Alert>
              )}

              <TabsContent value="peers">
                <PeersPage state={s} status={status.data} />
              </TabsContent>
              <TabsContent value="networks">
                <NetworksPage state={s} />
              </TabsContent>
              <TabsContent value="routing">
                <RoutingPage state={s} />
              </TabsContent>
              <TabsContent value="security">
                <SecurityPage state={s} />
              </TabsContent>
              <TabsContent value="host">
                <HostPage />
              </TabsContent>
              <TabsContent value="settings">
                <SettingsPage key={JSON.stringify(s.settings)} state={s} />
              </TabsContent>
            </main>
          </Tabs>
        </div>
      </PeerDialogProvider>
    </ReleaseNotesProvider>
  )
}
