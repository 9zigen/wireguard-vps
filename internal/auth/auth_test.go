package auth

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"encoding/binary"
	"encoding/json"
	"testing"
	"time"
)

// RFC 6238 appendix B test vectors (SHA-1, secret "12345678901234567890"), last 6 digits.
func TestTOTPVectors(t *testing.T) {
	secret := b32.EncodeToString([]byte("12345678901234567890"))
	for unix, want := range map[int64]string{59: "287082", 1111111109: "081804", 1234567890: "005924", 2000000000: "279037"} {
		got, err := TOTPCode(secret, uint64(unix)/30)
		if err != nil || got != want {
			t.Errorf("t=%d: got %q, want %q (%v)", unix, got, want, err)
		}
	}
}

func TestVerifyTOTP(t *testing.T) {
	secret := NewTOTPSecret()
	now := time.Unix(1_700_000_000, 0)
	step := uint64(now.Unix()) / 30
	code, _ := TOTPCode(secret, step)
	got, ok := VerifyTOTP(secret, code, now, 0)
	if !ok || got != step {
		t.Fatalf("current code refused (%d, %v)", got, ok)
	}
	if _, ok := VerifyTOTP(secret, code, now, step); ok {
		t.Fatal("a code must not be accepted twice")
	}
	prev, _ := TOTPCode(secret, step-1)
	if _, ok := VerifyTOTP(secret, prev, now, 0); !ok {
		t.Fatal("previous step refused (clock drift)")
	}
	old, _ := TOTPCode(secret, step-2)
	if _, ok := VerifyTOTP(secret, old, now, 0); ok && old != code && old != prev {
		t.Fatal("a code two steps old was accepted")
	}
	for _, bad := range []string{"", "12345", "1234567", "abcdef"} {
		if _, ok := VerifyTOTP(secret, bad, now, 0); ok {
			t.Fatalf("%q accepted", bad)
		}
	}
}

func TestRecoveryCodes(t *testing.T) {
	plain, hashes := NewRecoveryCodes(8)
	if len(plain) != 8 || len(hashes) != 8 || plain[0] == plain[1] {
		t.Fatalf("codes: %v", plain)
	}
	if !LooksLikeRecovery(plain[0]) || LooksLikeRecovery("123456") {
		t.Fatal("recovery/TOTP codes not told apart")
	}
	// spacing, dashes and case do not matter when typing a code back
	typed := " " + plain[0][:5] + " " + plain[0][6:] + " "
	if HashRecovery(typed) != hashes[0] || HashRecovery(plain[1]) == hashes[0] {
		t.Fatal("recovery hash does not normalise input")
	}
}

// ------------------------------------------------------------------ a software authenticator

func cborHead(major byte, n int) []byte {
	switch {
	case n < 24:
		return []byte{major<<5 | byte(n)}
	case n < 256:
		return []byte{major<<5 | 24, byte(n)}
	default:
		return []byte{major<<5 | 25, byte(n >> 8), byte(n)}
	}
}
func cborBytes(b []byte) []byte { return append(cborHead(2, len(b)), b...) }
func cborText(s string) []byte  { return append(cborHead(3, len(s)), s...) }
func cborInt(n int) []byte {
	if n < 0 {
		return cborHead(1, -1-n)
	}
	return cborHead(0, n)
}

type softKey struct {
	priv  *ecdsa.PrivateKey
	id    []byte
	count uint32
}

func newSoftKey(t *testing.T) *softKey {
	k, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	return &softKey{priv: k, id: randBytes(32)}
}

func (k *softKey) authData(rpID string, flags byte, withKey bool) []byte {
	h := sha256.Sum256([]byte(rpID))
	b := append([]byte{}, h[:]...)
	b = append(b, flags)
	b = binary.BigEndian.AppendUint32(b, k.count)
	if withKey {
		b = append(b, make([]byte, 16)...) // aaguid
		b = binary.BigEndian.AppendUint16(b, uint16(len(k.id)))
		b = append(b, k.id...)
		pub, _ := k.priv.PublicKey.Bytes() // 0x04 || X || Y
		cose := cborHead(5, 5)
		cose = append(cose, cborInt(1)...)
		cose = append(cose, cborInt(2)...)
		cose = append(cose, cborInt(3)...)
		cose = append(cose, cborInt(-7)...)
		cose = append(cose, cborInt(-1)...)
		cose = append(cose, cborInt(1)...)
		cose = append(cose, cborInt(-2)...)
		cose = append(cose, cborBytes(pub[1:33])...)
		cose = append(cose, cborInt(-3)...)
		cose = append(cose, cborBytes(pub[33:])...)
		b = append(b, cose...)
	}
	return b
}

func clientDataJSON(typ, challenge, origin string) []byte {
	b, _ := json.Marshal(map[string]any{"type": typ, "challenge": challenge, "origin": origin, "crossOrigin": false})
	return b
}

func (k *softKey) register(rpID, challenge, origin string, flags byte) (cd, att []byte) {
	cd = clientDataJSON("webauthn.create", challenge, origin)
	att = cborHead(5, 3)
	att = append(att, cborText("fmt")...)
	att = append(att, cborText("none")...)
	att = append(att, cborText("attStmt")...)
	att = append(att, cborHead(5, 0)...)
	att = append(att, cborText("authData")...)
	att = append(att, cborBytes(k.authData(rpID, flags|flagAT, true))...)
	return
}

func (k *softKey) assert(t *testing.T, rpID, challenge, origin string, flags byte) (cd, ad, sig []byte) {
	cd = clientDataJSON("webauthn.get", challenge, origin)
	ad = k.authData(rpID, flags, false)
	h := sha256.Sum256(cd)
	digest := sha256.Sum256(append(append([]byte{}, ad...), h[:]...))
	sig, err := ecdsa.SignASN1(rand.Reader, k.priv, digest[:])
	if err != nil {
		t.Fatal(err)
	}
	return
}

func TestWebAuthn(t *testing.T) {
	const host, rp, origin = "vpn.example.com", "vpn.example.com", "https://vpn.example.com"
	k := newSoftKey(t)

	ch := NewChallenge()
	cd, att := k.register(rp, ch, origin, flagUP|flagUV)
	cred, err := VerifyRegistration(cd, att, ch, host, rp)
	if err != nil {
		t.Fatal(err)
	}
	if cred.ID != B64(k.id) || cred.PublicKey == "" {
		t.Fatalf("credential: %+v", cred)
	}

	// registration must be bound to the challenge, the origin and user verification
	if _, err := VerifyRegistration(cd, att, NewChallenge(), host, rp); err == nil {
		t.Fatal("wrong challenge accepted")
	}
	cdEvil, attEvil := k.register(rp, ch, "https://evil.example", flagUP|flagUV)
	if _, err := VerifyRegistration(cdEvil, attEvil, ch, host, rp); err == nil {
		t.Fatal("foreign origin accepted")
	}
	cdNoUV, attNoUV := k.register(rp, ch, origin, flagUP)
	if _, err := VerifyRegistration(cdNoUV, attNoUV, ch, host, rp); err == nil {
		t.Fatal("registration without user verification accepted")
	}
	if _, err := VerifyRegistration(cd, att[:len(att)-5], ch, host, rp); err == nil {
		t.Fatal("truncated attestation accepted")
	}

	// a good sign-in
	ch = NewChallenge()
	cd, ad, sig := k.assert(t, rp, ch, origin, flagUP|flagUV)
	if _, err := VerifyAssertion(cred, cd, ad, sig, ch, host, rp); err != nil {
		t.Fatal(err)
	}

	// and everything that must not pass
	if _, err := VerifyAssertion(cred, cd, ad, sig, NewChallenge(), host, rp); err == nil {
		t.Fatal("replayed assertion accepted for a new challenge")
	}
	bad := append([]byte{}, sig...)
	bad[len(bad)-1] ^= 1
	if _, err := VerifyAssertion(cred, cd, ad, bad, ch, host, rp); err == nil {
		t.Fatal("tampered signature accepted")
	}
	cd2, ad2, sig2 := k.assert(t, rp, ch, "https://evil.example", flagUP|flagUV)
	if _, err := VerifyAssertion(cred, cd2, ad2, sig2, ch, host, rp); err == nil {
		t.Fatal("assertion from a foreign origin accepted")
	}
	cd3, ad3, sig3 := k.assert(t, "other.example", ch, origin, flagUP|flagUV)
	if _, err := VerifyAssertion(cred, cd3, ad3, sig3, ch, host, rp); err == nil {
		t.Fatal("assertion for another relying party accepted")
	}
	cd4, ad4, sig4 := k.assert(t, rp, ch, origin, flagUP)
	if _, err := VerifyAssertion(cred, cd4, ad4, sig4, ch, host, rp); err == nil {
		t.Fatal("assertion without user verification accepted")
	}
	other := newSoftKey(t)
	cd5, ad5, sig5 := other.assert(t, rp, ch, origin, flagUP|flagUV)
	if _, err := VerifyAssertion(cred, cd5, ad5, sig5, ch, host, rp); err == nil {
		t.Fatal("signature from another key accepted")
	}

	// signature counters: must increase once the authenticator uses them
	k.count = 5
	cd, ad, sig = k.assert(t, rp, ch, origin, flagUP|flagUV)
	n, err := VerifyAssertion(cred, cd, ad, sig, ch, host, rp)
	if err != nil || n != 5 {
		t.Fatalf("counter 5: %d, %v", n, err)
	}
	cred.SignCount = 5
	if _, err := VerifyAssertion(cred, cd, ad, sig, ch, host, rp); err == nil {
		t.Fatal("counter replay accepted")
	}
}

func TestOriginAndRPID(t *testing.T) {
	ok := [][2]string{
		{"https://vpn.example.com", "vpn.example.com"},
		{"https://vpn.example.com:8443", "vpn.example.com:8443"},
		{"http://localhost:8080", "localhost:8080"},
	}
	for _, c := range ok {
		if !CheckOrigin(c[0], c[1]) {
			t.Errorf("origin %s for host %s refused", c[0], c[1])
		}
	}
	bad := [][2]string{
		{"http://vpn.example.com", "vpn.example.com"},       // plain HTTP off localhost
		{"https://evil.example", "vpn.example.com"},         // other site
		{"https://vpn.example.com", "vpn.example.com:8443"}, // other port
		{"https://vpn.example.com.evil.example", "vpn.example.com"},
	}
	for _, c := range bad {
		if CheckOrigin(c[0], c[1]) {
			t.Errorf("origin %s for host %s accepted", c[0], c[1])
		}
	}
	if id, err := RPID("Vpn.Example.com:8443"); err != nil || id != "vpn.example.com" {
		t.Errorf("RPID: %q, %v", id, err)
	}
	for _, h := range []string{"10.8.0.1:8080", "[2001:db8::1]:443", "203.0.113.10"} {
		if _, err := RPID(h); err == nil {
			t.Errorf("RPID(%s): an IP address must be refused", h)
		}
	}
}
