package render

import (
	"strings"
	"testing"

	"github.com/9zigen/wireguard-vps/internal/store"
)

func TestMikroTikInboundMode(t *testing.T) {
	s := newStore(t)
	h := homeRouter(t, s)
	nid := net0(s).ID
	mustPeer(t, s, store.PeerInput{Name: ptr("office"), NetworkID: &nid, NoInternet: ptr(true), RoutedSubnets: &[]string{"192.168.20.0/24"}})
	st := s.Snapshot()
	h = st.Peer(h.ID)
	script, err := MikroTikScript(st, h, env0, MikroTikOpts{})
	if err != nil {
		t.Fatal(err)
	}
	contains(t, script,
		// cleanup of a previous run first, scoped to our tag
		`/interface wireguard remove [find where comment~"^wgdash wg-vps(:|\$)"]`,
		`/interface wireguard add name=wg-vps listen-port=13232 mtu=1420 private-key="`+h.PrivateKey+`" comment="wgdash wg-vps"`,
		`endpoint-port=51820 allowed-address=0.0.0.0/0,::/0 persistent-keepalive=25s comment="wgdash wg-vps: VPS"`,
		`/ip address add address=10.8.0.2/24 interface=wg-vps`,
		`/ipv6 address add address=2001:db8:200::1/64 interface=bridge advertise=yes`,
		`/ip route add dst-address=192.168.20.0/24 gateway=wg-vps`, // other site reachable
		`/routing table add name=wg-vps fib`,
		`/ip route add dst-address=0.0.0.0/0 gateway=wg-vps routing-table=wg-vps`,
		`/ipv6 route add dst-address=::/0 gateway=wg-vps routing-table=wg-vps`,
		`/routing rule add dst-address=192.168.0.0/16 action=lookup table=main`,
		`/routing rule add src-address=10.8.0.2/32 action=lookup table=wg-vps`,
		`/routing rule add src-address=2001:db8:200::/56 action=lookup table=wg-vps`,
		`new-connection-mark="wg-vps-in"`, `new-routing-mark=wg-vps`,
		`action=fasttrack-connection]] > 0) do={`,
		`out-interface=wg-vps dst-address-list=!"wgdash-wg-vps" action=masquerade`,
		`connection-nat-state=dstnat action=accept`,
	)
	// test mode must not move the LAN's internet
	if strings.Contains(script, `comment="wgdash wg-vps: LAN"`) {
		t.Error("inbound mode must not add a LAN routing rule")
	}
	if strings.Contains(script, "transparent IPv6 inbound") {
		t.Error("IPv6 inbound must be opt-in")
	}
	// own public prefix is not a "VPN destination"
	if strings.Contains(script, `address-list add list="wgdash-wg-vps" address=2001:db8:200::/56`) {
		t.Error("own public prefix listed as VPN destination")
	}
	// existing setup untouched: never a bare remove or a main-table default route
	for _, l := range strings.Split(script, "\n") {
		if !strings.HasPrefix(l, "#") && strings.Contains(l, "remove") && !strings.Contains(l, `comment~"^wgdash wg-vps`) {
			t.Errorf("unscoped remove: %s", l)
		}
		if strings.Contains(l, "dst-address=0.0.0.0/0") && !strings.Contains(l, "routing-table=wg-vps") {
			t.Errorf("default route in main table: %s", l)
		}
		for _, r := range l {
			if r > 127 {
				t.Errorf("non-ASCII in script: %s", l)
				break
			}
		}
	}
	rm, _ := MikroTikRemoveScript(h, MikroTikOpts{})
	contains(t, rm, `/routing rule remove [find where comment~"^wgdash wg-vps(:|\$)"]`)
}

func TestMikroTikFullModeAndOptions(t *testing.T) {
	s := newStore(t)
	h := homeRouter(t, s)
	st := s.Snapshot()
	h = st.Peer(h.ID)
	script, err := MikroTikScript(st, h, env0, MikroTikOpts{Mode: "full", Iface: "wg-ext", ListenPort: 13240,
		LANIface: "bridge-lan", IPv6Inbound: true, DMZHost: "192.168.1.10"})
	if err != nil {
		t.Fatal(err)
	}
	contains(t, script,
		`/routing rule add src-address=192.168.1.0/24 action=lookup table=wg-ext comment="wgdash wg-ext: LAN"`, // from routed_subnets
		`listen-port=13240`,
		`out-interface=bridge-lan connection-state=new action=accept comment="wgdash wg-ext: transparent IPv6 inbound"`,
		`action=dst-nat to-addresses=192.168.1.10`,
	)
	for _, bad := range []MikroTikOpts{{Mode: "x"}, {Iface: "bad name"}, {DMZHost: "::1"}, {LANSubnets: []string{"fd00::/64"}}} {
		if _, err := MikroTikScript(st, h, env0, bad); err == nil {
			t.Errorf("accepted %+v", bad)
		}
	}
	// full mode without any LAN subnet
	nid := net0(s).ID
	bare := mustPeer(t, s, store.PeerInput{Name: ptr("bare"), NetworkID: &nid})
	if _, err := MikroTikScript(s.Snapshot(), bare, env0, MikroTikOpts{Mode: "full"}); err == nil {
		t.Error("full mode without LAN subnets accepted")
	}
}
