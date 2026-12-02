# Changelog

Notes for each release of wgdash. The dashboard shows the section for a new version before you
update, and the section for the running version afterwards.

## v0.1.8

- **Host tab: protect the VPS itself.** An optional host firewall drops every new connection except SSH, WireGuard, the dashboard and the ports you open, and shows which listening services it would close before you apply it. `sudo wgdash firewall off` is the way back in from the console.
- **Slow down SSH guessing**: addresses that open too many new SSH connections are dropped.
- **Kernel network hardening**: no ICMP redirects or source routing, SYN cookies on.
- **Host audit.** Checks SSH password and root sign-in, brute-force protection, automatic security updates, a pending restart and the dashboard sign-in, with the command to fix each finding.
- **Tighter service sandbox.** The systemd unit restricts system calls, address families and devices. Run the installer again to get the new unit; `wgdash update` replaces only the binary.

## v0.1.7

- **Backup and restore.** Download the whole configuration (networks, peers and their keys, links, server settings) as one file from **Settings**, optionally protected with a passphrase, and restore it there or with `wgdash restore`. Sign-in settings are never part of a backup.
- **Release notes in the dashboard.** The update notice shows what a new version contains, and after updating you see what changed.
- **A quieter update notice.** A small marker in the header replaces the full-width banner once you have seen it.
- **Smoother interface.** Tabs slide and fade, dialogs grow out of the button that opened them and resize smoothly, buttons respond to presses, and each tab remembers its own scroll position.
- **Security and Settings use the full page width** instead of a narrow column.
- Buttons and links show a pointer cursor and a clear hover state; the page no longer shifts sideways when a scrollbar appears.
- **Peer configs no longer scroll sideways.** The config dialog keeps one width on both tabs, long `PostUp` lines and RouterOS commands wrap with an indent instead of scrolling (copying and downloading still give the original lines), and on phones the MikroTik mode picker fits the screen.

## v0.1.6

- **MikroTik Site mode** for routers that only bridge their LAN to other sites. Only the VPN networks go through the tunnel; the router's internet connection, NAT and firewall are left alone. It is the default for peers without a public address.
- **One-click QR code.** Each row of the peers table has a button that opens the QR code and config directly.
- The project is now under the MIT license, and the license text is included in the release tarballs.

## v0.1.5

- **MikroTik Regular WAN: keep inbound on the ISP address working.** An option sends replies to connections that arrive on the ISP uplink back out that uplink, so the old address keeps answering while DNS moves.
- The Regular WAN script creates an address list with the tunnel address and the VPS public IPv4, for use in port-forward rules.

## v0.1.4

- Form fields with and without a hint now line up.
- A clearer message when passkeys cannot be used because the dashboard was opened by IP address.
- Refreshed screenshots.

## v0.1.3

- **MikroTik Regular WAN mode.** The tunnel becomes the router's internet uplink under your existing firewall, with optional failover across several ISP uplinks.
- Firewall and NAT rules are placed by item id, which works in imported scripts.

## v0.1.2

- **Installing next to an existing WireGuard setup.** The first network picks a free interface name, UDP port and subnet instead of colliding with `wg0`, 51820 or `10.8.0.0/24`.
- Thin, themed scrollbars.
- Reorganised README with a quick start, reference tables and troubleshooting.

## v0.1.1

First public release.

- WireGuard networks with per-network egress (VPS NAT, exit peer, none), site-to-site routing, network links and peer isolation.
- Public IPv4 passthrough and routed public IPv6 prefixes for a peer.
- Dashboard with QR codes, config downloads, key rotation, an access matrix and a preview of everything applied to the host.
- MikroTik RouterOS script export.
- Two-factor codes, passkeys, an allowlist of networks, VPN-only and public dashboard access, built-in HTTPS and a sign-in log.
- Update notice in the dashboard and `wgdash update`.
