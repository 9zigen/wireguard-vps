#!/usr/bin/env bash
# wgdash installer for Debian/Ubuntu (apt) and Fedora/RHEL/Alma/Rocky (dnf).
# Run from an unpacked release tarball (or after `make build`, from the repo root):
#   sudo ./install.sh [--endpoint vpn.example.com] [--bind 127.0.0.1:8080]
set -euo pipefail

ENDPOINT=""
BIND="127.0.0.1:8080"
while [[ $# -gt 0 ]]; do
  case "$1" in
    --endpoint) ENDPOINT="$2"; shift 2 ;;
    --bind) BIND="$2"; shift 2 ;;
    -h|--help) sed -n '2,4p' "$0"; exit 0 ;;
    *) echo "unknown option $1"; exit 1 ;;
  esac
done
[[ $EUID -eq 0 ]] || { echo "run as root"; exit 1; }

HERE="$(cd "$(dirname "$0")" && pwd)"
BIN=""
for c in "$HERE/wgdash" "$HERE/../bin/wgdash" "$HERE/bin/wgdash"; do [[ -x "$c" ]] && BIN="$c" && break; done
[[ -n "$BIN" ]] || { echo "wgdash binary not found next to install.sh – run 'make build' first"; exit 1; }
UNIT="$HERE/wgdash.service"; [[ -f "$UNIT" ]] || UNIT="$HERE/../deploy/wgdash.service"

echo "==> installing packages"
if command -v apt-get >/dev/null; then
  apt-get update -q
  DEBIAN_FRONTEND=noninteractive apt-get install -y -q wireguard-tools nftables iproute2
elif command -v dnf >/dev/null; then
  dnf install -y -q wireguard-tools nftables iproute
else
  echo "unsupported distro: install wireguard-tools, nftables and iproute2 manually"; exit 1
fi
modprobe wireguard || true
echo wireguard > /etc/modules-load.d/wireguard.conf

echo "==> enabling IP forwarding"
cat > /etc/sysctl.d/90-wgdash.conf <<SYSCTL
net.ipv4.ip_forward = 1
net.ipv6.conf.all.forwarding = 1
net.ipv4.conf.all.src_valid_mark = 1
# keep accepting router advertisements on the WAN while forwarding (SLAAC-configured VPSes)
net.ipv6.conf.all.accept_ra = 2
net.ipv6.conf.default.accept_ra = 2
SYSCTL
WAN_IF="$(ip -o route get 1.1.1.1 2>/dev/null | sed -n 's/.* dev \([^ ]*\).*/\1/p')"
[[ -n "$WAN_IF" ]] && echo "net.ipv6.conf.$WAN_IF.accept_ra = 2" >> /etc/sysctl.d/90-wgdash.conf
sysctl -q --system

echo "==> installing binary and service"
install -m 755 "$BIN" /usr/local/bin/wgdash
install -m 644 "$UNIT" /etc/systemd/system/wgdash.service
mkdir -p /var/lib/wgdash && chmod 700 /var/lib/wgdash
if [[ ! -f /etc/default/wgdash ]]; then
  cat > /etc/default/wgdash <<ENV
WGDASH_BIND=$BIND
# WGDASH_SECURE_COOKIE=1   # set when served behind HTTPS
ENV
fi

export WGDASH_STATE=/var/lib/wgdash/state.json
[[ -n "$ENDPOINT" ]] && /usr/local/bin/wgdash set-endpoint "$ENDPOINT"
if ! grep -q '"admin_hash": "scrypt' "$WGDASH_STATE" 2>/dev/null; then
  PW="$(head -c 18 /dev/urandom | base64 | tr -d '/+=' | head -c 20)"
  echo "$PW" | /usr/local/bin/wgdash set-password --stdin >/dev/null
  GENERATED_PW="$PW"
fi

systemctl daemon-reload
systemctl enable wgdash >/dev/null
systemctl restart wgdash

echo
echo "==> wgdash $(/usr/local/bin/wgdash version) is running on $BIND"
[[ -n "${GENERATED_PW:-}" ]] && echo "    admin password: $GENERATED_PW   (change it in Settings, or: wgdash set-password)"
echo "    open 51820/udp in your provider's firewall (plus one port per extra network)"
if [[ "$BIND" == 127.0.0.1:* ]]; then
  echo "    from your machine: ssh -L 8080:127.0.0.1:${BIND##*:} root@<vps>   then open http://localhost:8080"
fi
