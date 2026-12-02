# wgdash

[![CI](https://github.com/9zigen/wireguard-vps/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/9zigen/wireguard-vps/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/9zigen/wireguard-vps?sort=semver)](https://github.com/9zigen/wireguard-vps/releases/latest)
[![Go version](https://img.shields.io/github/go-mod/go-version/9zigen/wireguard-vps)](go.mod)

A self-hosted WireGuard server for a VPS, with a web dashboard and flexible routing between networks. It ships as **one static Go binary** with the React dashboard embedded.

![Peers](docs/peers.png)

- **Several networks**: each is its own WireGuard interface (`wg0`, `wg1`, …) with its own subnet (IPv4 plus optional IPv6) and UDP port.
- **Egress per network**: internet traffic leaves through **VPS NAT**, through an **exit peer** (a home box, another VPS, a residential line), or is **blocked** (a private mesh only).
- **Site-to-site**: a peer can advertise LAN subnets behind it. The VPS routes them into the tunnel and pushes them to every peer that can reach them.
- **Network links**: a matrix that decides which networks may talk to each other. Everything else is dropped.
- **Peer isolation**: optionally block client-to-client traffic inside a network.
- **Per-peer internet access**, **public IPv4 passthrough** (the VPS static IP forwarded 1:1) and **routed public IPv6 prefixes**, all without NAT where it matters.
- **Inbound default-deny**: the internet can only reach peers you explicitly gave a public address.
- **Per-peer client routing**: full tunnel, split tunnel (AllowedIPs computed from what the peer can reach), or custom.
- **Dashboard**: live handshake/transfer/throughput, QR codes, `.conf` downloads, bring-your-own public key, key rotation, enable/disable, light and dark themes, and a preview of every command and nft rule it applies.

| | |
|---|---|
| ![Routing](docs/routing.png) | ![Config](docs/config.png) |

## Stack

- **Backend**: Go 1.26 using only the standard library (`net/http` routing) plus `golang.org/x/crypto` (Curve25519 keys, scrypt). On the host it drives `ip`, `wg` and `nft`. It doesn't use wg-quick or iptables on the server.
- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, [shadcn/ui](https://ui.shadcn.com) (new-york style, Radix primitives), TanStack Query and lucide icons. It is embedded with `go:embed`.

## Install

On the VPS (Debian/Ubuntu/Fedora/RHEL family, amd64 or arm64):

```bash
curl -fsSL https://github.com/9zigen/wireguard-vps/releases/latest/download/install.sh | sudo bash -s -- --endpoint vpn.example.com
```

It downloads the latest release, verifies it against the release's `SHA256SUMS`, and installs it. Prefer to look first? Download a release tarball and run the same script from it:

```bash
tar xzf wgdash-linux-amd64.tar.gz && cd wgdash-amd64
sudo ./install.sh --endpoint vpn.example.com
```

Or build it yourself (needs Go 1.26+ and Node 22+) and copy it over:

```bash
git clone https://github.com/9zigen/wireguard-vps.git && cd wireguard-vps
make dist                                   # dist/wgdash-linux-{amd64,arm64}.tar.gz, SHA256SUMS, install.sh
scp dist/wgdash-linux-amd64.tar.gz root@vps:
```

The installer adds `wireguard-tools`, `nftables` and `iproute2` if they are missing, turns on IP forwarding, installs `/usr/local/bin/wgdash` and a hardened systemd unit, prints a generated admin password, and checks that the service stays up. Open **51820/udp** in your provider's firewall (plus one port per extra network).

Installer options: `--endpoint HOST`, `--bind ADDR`, `--version vX.Y.Z` (a specific release), `--uninstall` (keeps state and keys; add `--purge` to delete them).

### Updating

The dashboard asks GitHub for new releases twice a day and shows a notice when one exists (**Settings → Software** has the details and a *Check now* button). Nothing is installed automatically. To update, on the VPS:

```bash
sudo wgdash update          # download, verify the checksum, replace the binary, restart the service
wgdash update -check        # only report; exits 10 when an update is available
```

Peers stay connected through an update: the WireGuard interfaces live in the kernel and are re-synced, not recreated. State, keys, the password and `/etc/default/wgdash` are untouched. Re-running the installer does the same and also refreshes the systemd unit and sysctl settings – use that when the release notes mention changes to them.

Set `WGDASH_UPDATE_CHECK=0` in `/etc/default/wgdash` to turn the check off; the dashboard then makes no outbound requests.

The dashboard listens on `127.0.0.1:8080` by default, so reach it through SSH:

```bash
ssh -L 8080:127.0.0.1:8080 root@your-vps   # then open http://localhost:8080
```

Other ways to reach it are under **Security → Where the dashboard is reachable**; no restart is needed:
- **VPN peers**: the dashboard also listens on each network's server address (`http://10.8.0.1:8080`). wgdash adds a firewall rule so that port only answers through the tunnels.
- **Internet**: port 443 on every address, over built-in HTTPS (see below).
- **HTTPS reverse proxy** (Caddy/nginx) in front of `127.0.0.1:8080`: set `WGDASH_SECURE_COOKIE=1` and `WGDASH_TRUSTED_PROXIES=127.0.0.1` in `/etc/default/wgdash`.

### Securing the dashboard

Everything here is on the **Security** tab.

- **Two-factor codes** (TOTP): scan the QR code with an authenticator app. The password then also needs a 6-digit code. You get eight one-time recovery codes.
- **Passkeys**: sign in with a fingerprint, face or security key, without the password. Browsers only allow passkeys over HTTPS or on `http://localhost` (an SSH tunnel counts), and a passkey works only on the hostname it was created on. With a passkey registered you can turn password sign-in off entirely.
- **Allowed networks**: a list of networks that may reach the dashboard at all, for example your VPN subnets. Everything else is refused before the sign-in page. Loopback always gets through, so an SSH tunnel remains a way in.
- **Sign-in activity** and **Sign out everywhere else**.
- Adding a passkey, turning two-factor off and similar changes ask for the password again.

**Built-in HTTPS.** Set `WGDASH_TLS` in `/etc/default/wgdash` (or pass `--https auto|self` to the installer) and restart:

| `WGDASH_TLS` | What you get |
|---|---|
| `auto` | A Let's Encrypt certificate for the endpoint hostname, served on port 443 once dashboard access is set to **Internet**. Port 443 must be reachable from the internet. Setting this accepts the [Let's Encrypt Subscriber Agreement](https://letsencrypt.org/repository/). |
| `self` | A self-signed certificate on every non-loopback address, including the VPN addresses. Your browser will warn once; compare the fingerprint with `wgdash tls-fingerprint`. |

The loopback address always stays plain HTTP, for SSH tunnels and reverse proxies.

**Locked out?** On the VPS, `sudo wgdash reset-login` removes two-factor codes, passkeys and the allowed-networks list, turns password sign-in back on and signs everyone out. The password is kept; `sudo wgdash set-password` changes it.

### CLI

```
wgdash serve [-bind ADDR]     run the dashboard (applies state on start; SIGHUP re-applies)
wgdash set-password [-stdin]
wgdash set-endpoint HOST
wgdash apply                  re-apply state to the host
wgdash down                   remove every interface, route, rule and nft table wgdash created
wgdash peer-conf NAME         print a peer's client config
wgdash update [-check]        install the latest release and restart the service
wgdash reset-login            remove 2FA, passkeys and the allowed-networks list (keeps the password)
wgdash tls-fingerprint        SHA-256 fingerprint of the self-signed certificate
```

## Scenarios

The **Networks** page has one-click shortcuts for these, and **Add peer** starts with a role picker (Device, Home router · static IP, Site · LAN bridge, Server/IoT, Custom).

![Scenarios](docs/scenarios.png)

**1. Home router with the VPS's static IP – fully transparent, IPv4 and IPv6.** The router peer gets:
- **Public IPv4 passthrough**: a 1:1 DNAT of the VPS address to the router, plus SNAT of the router's outbound traffic to that address. Inbound connections arrive with their real source IP. Ports the VPS itself listens on (SSH, the WireGuard ports, anything else detected with `ss`) stay on the VPS, so you can't lock yourself out. Add more under **Settings → Public addresses**.
- **Routed public prefixes**: e.g. a /56 your provider routes to the VPS, sent to the router **without NAT**, with inbound allowed. Delegate it to your LAN on the router. wgdash warns when a prefix is only *on-link* on the VPS (it would need an NDP proxy).
- Locked to full tunnel, so replies go back through the VPS.

**MikroTik as the home router.** The peer's config dialog has a **MikroTik** tab that generates a RouterOS 7 script (`.rsc`). It adds a *new* WireGuard interface next to whatever the router already has:
- Nothing existing is changed. It uses its own routing table and routing rules (appended after yours). Private destinations (10/8, 172.16/12, 192.168/16, 100.64/10, fc00::/7) stay on the main table, so existing tunnels keep their routes.
- Every object is tagged `comment="wgdash <iface>"`. The script first removes its own earlier objects (safe to re-run), and an **undo script** removes everything it added.
- **Test mode** (default): the public IPv4/IPv6 reach your network, and replies to connections that came in through the VPS go back through it (connection marks, excluded from FastTrack). The LAN's IPv4 internet stays on your ISP.
- **Full mode**: the LAN subnets' internet leaves through the VPS (case 1 complete).
- Firewall: new connections arriving through the VPS are dropped, except port forwards (`dst-nat … in-interface=wg-vps`), an optional DMZ host and VPN peers. Inbound IPv6 to the LAN is opt-in.

![MikroTik export](docs/mikrotik.png)

**2. Bridge two or more LANs without internet.** A network with egress *none*. Each site advertises its LAN subnet in **routed** mode (no NAT, real addresses on both sides), and the others get those subnets in their split-tunnel AllowedIPs. Nothing in the network can reach the internet.

**3. Combination.** One VPS-NAT network holding the home router (static IP + IPv6) and sites with **internet off**. Internet is now a per-peer setting: those peers may only reach VPN destinations (networks, site LANs, public prefixes), enforced in nftables. Alternatively, keep a separate bridge network and link it under **Routing**.

The **Routing → Access matrix** shows who can open connections to whom, how each peer reaches the internet, and what is reachable from the internet. It is computed from the same rules wgdash applies.

![Access matrix](docs/routing.png)

## Routing recipes

| Goal | How |
|---|---|
| Classic VPN, internet exits from the VPS | Network egress **VPS NAT**, peers on **Full tunnel** |
| Reach only private resources | Peer routing **Split tunnel** |
| Exit through your home connection | Create network *via-home*, add the home box as a peer, set egress **Exit peer → home box**. Run the generated config on it with `wg-quick` (it includes forwarding and NAT PostUp rules). Clients in that network use full tunnel. |
| Office LAN reachable from the VPN | Add the office router as a peer with routed subnet `192.168.10.0/24`. Leave "masquerade into LAN" on, or turn it off and add a route on the LAN router back to the VPN subnets. |
| Servers that road-warriors can reach but that have no internet | Network *servers* with egress **None**, link it to *roadwarriors* in **Routing → Network links** |
| Guests who can't see each other | Turn on **Isolate peers** for the network |

### How it works on the host

- Interfaces are created with `ip link add … type wireguard`, configured with `wg syncconf` (existing sessions stay up), and tagged with the alias `wgdash-managed`.
- Site subnets get routes in `main` tagged `proto 177`, so wgdash can flush its own routes and never touch yours.
- Exit-peer egress uses policy routing: table `51800+N` holds a default route via the network's interface. `ip rule`s at priorities `20000–20999` send that subnet's traffic there. A `suppress_prefixlength 0` rule keeps specific routes (other VPN networks, site LANs) working. **It fails closed**: if the exit peer is down, that traffic is dropped and does not leak out of the VPS.
- Public IPv4 passthrough uses a `prerouting` DNAT (with `return` rules for kept ports) and a per-peer `snat` placed before the network masquerade. Routed public prefixes are never masqueraded.
- Forwarding policy, NAT and MSS clamping live in a single nftables table `inet wgdash`, which is replaced atomically on each apply.
- State is in `/var/lib/wgdash/state.json` (0600, holds private keys). Every change is validated as a whole state before it is written atomically. The service re-applies it on start, so it survives reboots.

## Security notes

- Generated client private keys are stored on the server so they can be shown as QR codes. For sensitive devices, paste the device's own **public key** when you create the peer. The private key then never touches the VPS.
- Sessions are HMAC-signed, HttpOnly, SameSite=Strict cookies. Changes need a custom header (CSRF protection), sign-in attempts are rate-limited per client address, and a strict Content Security Policy is set. Changing the password signs out every session.
- Two-factor secrets, recovery-code hashes and passkey public keys live in the state file and are never sent to the browser. Passkey verification requires user verification (PIN or biometric) and is bound to the dashboard's origin.
- If the host already runs a firewall with a `drop` policy on forward (ufw, firewalld, Docker), it must also allow the forwarded traffic. An accept in wgdash's chain can't override a drop in another chain. For ufw: `ufw route allow in on wg0` and `ufw allow 51820/udp`.

## Development

```bash
make dev    # Go backend in dry-run on :8080 + Vite on http://localhost:5173 (hot reload, /api proxied)
make test   # go vet, go test (includes `nft -c` syntax check if nft is installed), tsc
make build  # bin/wgdash with the dashboard embedded
```

For `make dev`, set a password first: `WGDASH_DRY_RUN=1 WGDASH_STATE=./dev-state.json go run ./cmd/wgdash set-password`. Dry-run mode never touches the host. **Routing → Applied plan** shows exactly what would run.

```
cmd/wgdash/          CLI entry point
internal/store/      state model, validation, persistence, key generation
internal/render/     pure functions: wg configs, client configs, nftables, ip routes/rules
internal/system/     applies the plan to the host, reads `wg show` status
internal/api/        HTTP API, sessions, access control, embedded SPA serving
internal/auth/       TOTP, recovery codes and passkey (WebAuthn) verification
internal/update/     release check and self-update
web/                 React + shadcn/ui dashboard (src/components/ui are shadcn components)
deploy/              install.sh, systemd unit
```

To add more shadcn components later: `cd web && npx shadcn@latest add <component>`. `components.json` is already set up.
