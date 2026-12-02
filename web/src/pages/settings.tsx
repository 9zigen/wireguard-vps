import * as React from "react"
import { toast } from "sonner"

import { GlobeIcon } from "lucide-react"

import { Field } from "@/components/field"
import { UpdateCard } from "@/components/update-notice"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { api, type AppState, useApiMutation } from "@/lib/api"
import { toList } from "@/lib/format"

export function SettingsPage({ state }: { state: AppState }) {
  const [s, setS] = React.useState({
    endpoint: state.settings.endpoint,
    wan_iface: state.settings.wan_iface,
    default_dns: state.settings.default_dns,
    keep_ports: state.settings.keep_ports.join(", "),
  })
  const save = useApiMutation(() => api("PUT", "/api/settings", { ...s, keep_ports: toList(s.keep_ports) }), {
    success: "Settings saved",
  })

  const [pw, setPw] = React.useState({ current: "", new: "" })
  const changePw = useApiMutation(() => api("POST", "/api/password", pw), {
    success: "Password changed",
    onSuccess: () => setPw({ current: "", new: "" }),
  })

  return (
    <div className="grid max-w-3xl gap-6">
      <Card>
        <form
          className="contents"
          onSubmit={(e) => {
            e.preventDefault()
            save.mutate(undefined, { onError: (e) => toast.error(e.message) })
          }}
        >
          <CardHeader>
            <CardTitle>Server</CardTitle>
            <CardDescription>Used when generating client configs and NAT rules.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Field label="Public endpoint" hint="Hostname or IP that clients connect to." className="sm:col-span-2">
              <Input
                value={s.endpoint}
                onChange={(e) => setS({ ...s, endpoint: e.target.value })}
                placeholder="vpn.example.com"
              />
            </Field>
            <Field
              label="WAN interface"
              hint={`Leave empty to auto-detect (detected: ${state.settings.wan_detected || "none"}).`}
            >
              <Input
                className="font-mono"
                value={s.wan_iface}
                onChange={(e) => setS({ ...s, wan_iface: e.target.value })}
                placeholder="auto"
              />
            </Field>
            <Field label="Default client DNS">
              <Input
                value={s.default_dns}
                onChange={(e) => setS({ ...s, default_dns: e.target.value })}
                placeholder="1.1.1.1"
              />
            </Field>
          </CardContent>
          <CardFooter className="justify-end">
            <Button type="submit" disabled={save.isPending}>
              Save
            </Button>
          </CardFooter>
        </form>
      </Card>

      <Card>
        <form
          className="contents"
          onSubmit={(e) => {
            e.preventDefault()
            save.mutate(undefined, { onError: (e) => toast.error(e.message) })
          }}
        >
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <GlobeIcon className="size-4" /> Public addresses
            </CardTitle>
            <CardDescription>
              Addresses on the WAN interface, and which ports stay on the VPS when its IPv4 is forwarded to a peer.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            <div className="grid gap-2">
              <span className="text-sm font-medium">WAN addresses</span>
              <div className="flex flex-wrap gap-1">
                {state.settings.wan_addrs.length ? (
                  state.settings.wan_addrs.map((a) => (
                    <Badge key={a} variant="outline" className="font-mono">
                      {a}
                    </Badge>
                  ))
                ) : (
                  <span className="text-sm text-muted-foreground">none detected</span>
                )}
              </div>
            </div>
            <div className="grid gap-2">
              <span className="text-sm font-medium">Kept on the VPS</span>
              <div className="flex flex-wrap gap-1">
                {state.settings.keep_tcp.map((p) => (
                  <Badge key={"t" + p} variant="secondary" className="font-mono">
                    tcp/{p}
                  </Badge>
                ))}
                {state.settings.keep_udp.map((p) => (
                  <Badge key={"u" + p} variant="secondary" className="font-mono">
                    udp/{p}
                  </Badge>
                ))}
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Detected automatically: every port a service on the VPS listens on publicly (e.g. SSH) and the WireGuard
                ports. Re-apply after starting new services.
              </p>
            </div>
            <Field
              label="Extra ports to keep"
              hint="For services that aren't listening yet, e.g. tcp/443, udp/5000-5010."
            >
              <Input
                className="font-mono"
                value={s.keep_ports}
                onChange={(e) => setS({ ...s, keep_ports: e.target.value })}
                placeholder="tcp/443"
              />
            </Field>
          </CardContent>
          <CardFooter className="justify-end">
            <Button type="submit" disabled={save.isPending}>
              Save
            </Button>
          </CardFooter>
        </form>
      </Card>

      <Card>
        <form
          className="contents"
          onSubmit={(e) => {
            e.preventDefault()
            changePw.mutate(undefined, { onError: (e) => toast.error(e.message) })
          }}
        >
          <CardHeader>
            <CardTitle>Admin password</CardTitle>
            <CardDescription>Changing it signs out every other session.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Field label="Current password">
              <Input
                type="password"
                autoComplete="current-password"
                value={pw.current}
                onChange={(e) => setPw({ ...pw, current: e.target.value })}
              />
            </Field>
            <Field label="New password" hint="At least 8 characters.">
              <Input
                type="password"
                autoComplete="new-password"
                minLength={8}
                value={pw.new}
                onChange={(e) => setPw({ ...pw, new: e.target.value })}
              />
            </Field>
          </CardContent>
          <CardFooter className="justify-end">
            <Button type="submit" variant="outline" disabled={changePw.isPending || !pw.current || !pw.new}>
              Change password
            </Button>
          </CardFooter>
        </form>
      </Card>

      <UpdateCard update={state.update} />
    </div>
  )
}
