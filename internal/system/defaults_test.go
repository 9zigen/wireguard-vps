package system

import (
	"net/netip"
	"testing"
)

func TestPickDefaults(t *testing.T) {
	// a clean host gets the usual values and no notes
	d := pickDefaults(hostUse{ifaces: map[string]bool{"eth0": true}, ports: map[int]bool{22: true}})
	if d.Iface != "wg0" || d.Port != 51820 || d.CIDR != "10.8.0.0/24" || len(d.Notes) != 0 {
		t.Fatalf("clean host: %+v", d)
	}

	// an existing wg-quick tunnel on wg0 / 51820 / 10.8.0.1/24
	d = pickDefaults(hostUse{
		ifaces: map[string]bool{"eth0": true, "wg0": true},
		ports:  map[int]bool{51820: true},
		nets:   []netip.Prefix{netip.MustParsePrefix("10.8.0.0/24"), netip.MustParsePrefix("203.0.113.0/24")},
		wg:     []string{"wg0"},
	})
	if d.Iface != "wg1" || d.Port != 51821 || d.CIDR != "10.9.0.0/24" {
		t.Fatalf("existing wg0: %+v", d)
	}
	if len(d.Notes) != 2 {
		t.Fatalf("notes: %v", d.Notes)
	}

	// gaps are skipped independently, and a wide existing network blocks every subnet inside it
	d = pickDefaults(hostUse{
		ifaces: map[string]bool{"wg0": true, "wg1": true},
		ports:  map[int]bool{51820: true, 51821: true, 51822: true},
		nets:   []netip.Prefix{netip.MustParsePrefix("10.8.0.0/14")}, // 10.8 – 10.11
	})
	if d.Iface != "wg2" || d.Port != 51823 || d.CIDR != "10.12.0.0/24" {
		t.Fatalf("crowded host: %+v", d)
	}

	// only the port is taken (e.g. another UDP service)
	d = pickDefaults(hostUse{ifaces: map[string]bool{}, ports: map[int]bool{51820: true}})
	if d.Iface != "wg0" || d.Port != 51821 || d.CIDR != "10.8.0.0/24" || len(d.Notes) != 1 {
		t.Fatalf("port only: %+v", d)
	}
}

func TestParseWGQuick(t *testing.T) {
	port, nets := parseWGQuick(`[Interface]
PrivateKey = xxx
Address = 10.8.0.1/24, fd00::1/64   # server
ListenPort = 51820 # default

[Peer]
PublicKey = yyy
AllowedIPs = 10.8.0.2/32
`)
	if port != 51820 || len(nets) != 1 || nets[0].String() != "10.8.0.0/24" {
		t.Fatalf("got %d %v", port, nets)
	}
	if port, nets := parseWGQuick("garbage\n\n"); port != 0 || len(nets) != 0 {
		t.Fatalf("garbage: %d %v", port, nets)
	}
}
