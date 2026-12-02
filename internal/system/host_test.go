package system

import (
	"slices"
	"testing"
)

func TestSSHDConfig(t *testing.T) {
	conf := map[string][]string{}
	parseSSHD(conf, "# Port 23\nPort 2222\nPort=22\nPasswordAuthentication no\nPasswordAuthentication yes\nListenAddress 0.0.0.0:2200\nListenAddress [::]\n", false)
	if got := sshPorts(conf); !slices.Equal(got, []string{"22", "2200", "2222"}) {
		t.Fatalf("ports = %v", got)
	}
	if conf["passwordauthentication"][0] != "no" || len(conf["passwordauthentication"]) != 1 {
		t.Fatalf("the first value must win: %v", conf["passwordauthentication"])
	}
	if got := sshPorts(map[string][]string{}); !slices.Equal(got, []string{"22"}) {
		t.Fatalf("default port = %v", got)
	}
	if !inPorts([]string{"22", "5000-5010"}, "5005") || inPorts([]string{"22", "5000-5010"}, "5011") {
		t.Fatal("port range matching is wrong")
	}
}
