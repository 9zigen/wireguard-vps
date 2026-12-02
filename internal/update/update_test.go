package update

import (
	"archive/tar"
	"bytes"
	"compress/gzip"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"runtime"
	"testing"
)

func TestNewer(t *testing.T) {
	cases := []struct {
		cur, latest string
		want        bool
	}{
		{"v0.1.0", "v0.1.1", true},
		{"v0.1.0", "v0.2.0", true},
		{"v0.9.9", "v1.0.0", true},
		{"0.1.0", "v0.1.1", true},
		{"v0.1.1", "v0.1.1", false},
		{"v0.2.0", "v0.1.9", false},
		{"v0.1.10", "v0.1.9", false},
		{"v0.1.0-3-gabc123-dirty", "v0.1.0", false},
		{"v0.1.0-3-gabc123", "v0.1.1", true},
		{"dev", "v9.9.9", false},
		{"d82b4da", "v9.9.9", false},
		{"v0.1.0", "nightly", false},
	}
	for _, c := range cases {
		if got := Newer(c.cur, c.latest); got != c.want {
			t.Errorf("Newer(%q, %q) = %v, want %v", c.cur, c.latest, got, c.want)
		}
	}
}

func TestChecker(t *testing.T) {
	tag := "v0.2.0"
	fail := false
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if fail || r.URL.Path != "/repos/"+Repo+"/releases/latest" {
			http.Error(w, "nope", 500)
			return
		}
		fmt.Fprintf(w, `{"tag_name":%q,"html_url":"https://github.com/%s/releases/tag/%s","body":"- one\r\n- two"}`, tag, Repo, tag)
	}))
	defer srv.Close()

	c := NewChecker("v0.1.0")
	c.API = srv.URL
	c.Changelog = "# Changelog\n\n## v0.2.0\n\n- newer\n\n## v0.1.0 (2026-01-01)\n\n- first\n- release\n\n## v0.0.9\n\n- older\n"
	if i := c.Info(); !i.Enabled || i.Current != "v0.1.0" || i.Available || i.CheckedAt != 0 {
		t.Fatalf("before the first check: %+v", i)
	}
	i := c.Check(context.Background())
	if !i.Available || i.Latest != tag || i.Error != "" || i.CheckedAt == 0 {
		t.Fatalf("after check: %+v", i)
	}
	if i.Notes != "- one\n- two" || i.CurrentNotes != "- first\n- release" {
		t.Fatalf("notes: %q / %q", i.Notes, i.CurrentNotes)
	}
	fail = true
	if i := c.Check(context.Background()); i.Error == "" || !i.Available || i.Latest != tag {
		t.Fatalf("a failed check must keep the last known release: %+v", i)
	}
	fail = false
	c.Current = tag
	if i := c.Check(context.Background()); i.Available || i.Notes != "" || i.CurrentNotes != "- newer" {
		t.Fatalf("up to date but reported available, or wrong notes: %+v", i)
	}
	if Notes(c.Changelog, "dev") != "" || Notes(c.Changelog, "v9.9.9") != "" {
		t.Fatal("notes returned for a version without a section")
	}
}

func tarball(t *testing.T, files map[string]string) []byte {
	t.Helper()
	var buf bytes.Buffer
	zw := gzip.NewWriter(&buf)
	tw := tar.NewWriter(zw)
	for name, body := range files {
		if err := tw.WriteHeader(&tar.Header{Name: name, Mode: 0o755, Size: int64(len(body)), Typeflag: tar.TypeReg}); err != nil {
			t.Fatal(err)
		}
		if _, err := tw.Write([]byte(body)); err != nil {
			t.Fatal(err)
		}
	}
	tw.Close()
	zw.Close()
	return buf.Bytes()
}

func TestInstall(t *testing.T) {
	asset := AssetName(runtime.GOARCH)
	tgz := tarball(t, map[string]string{
		"wgdash-" + runtime.GOARCH + "/install.sh": "#!/bin/sh\n",
		"wgdash-" + runtime.GOARCH + "/wgdash":     "new binary",
	})
	sum := sha256.Sum256(tgz)
	sums := hex.EncodeToString(sum[:]) + "  " + asset + "\n"
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/v0.2.0/" + asset:
			w.Write(tgz)
		case "/v0.2.0/SHA256SUMS":
			w.Write([]byte(sums))
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()

	exe := filepath.Join(t.TempDir(), "wgdash")
	if err := os.WriteFile(exe, []byte("old binary"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := Install(context.Background(), srv.Client(), srv.URL, "v0.2.0", exe); err != nil {
		t.Fatal(err)
	}
	b, _ := os.ReadFile(exe)
	fi, _ := os.Stat(exe)
	if string(b) != "new binary" || fi.Mode().Perm() != 0o755 {
		t.Fatalf("installed %q with mode %v", b, fi.Mode())
	}

	// a checksum that does not match must leave the binary alone
	sums = "0000000000000000000000000000000000000000000000000000000000000000  " + asset + "\n"
	if err := os.WriteFile(exe, []byte("old binary"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := Install(context.Background(), srv.Client(), srv.URL, "v0.2.0", exe); err == nil {
		t.Fatal("checksum mismatch accepted")
	}
	if b, _ := os.ReadFile(exe); string(b) != "old binary" {
		t.Fatalf("binary replaced despite the checksum mismatch: %q", b)
	}
}
