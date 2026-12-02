// Package auth implements the dashboard's second factors: TOTP codes with recovery codes
// (this file) and passkeys (webauthn.go). It has no state of its own.
package auth

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha1"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base32"
	"encoding/binary"
	"encoding/hex"
	"fmt"
	"net/url"
	"strings"
	"time"
)

const (
	totpPeriod = 30 // seconds
	totpDigits = 6
)

var b32 = base32.StdEncoding.WithPadding(base32.NoPadding)

func randBytes(n int) []byte {
	b := make([]byte, n)
	if _, err := rand.Read(b); err != nil {
		panic(err)
	}
	return b
}

// NewTOTPSecret returns a fresh 160-bit secret in base32, as authenticator apps expect.
func NewTOTPSecret() string { return b32.EncodeToString(randBytes(20)) }

// TOTPURI is the otpauth:// URI encoded in the setup QR code.
func TOTPURI(secret, issuer, account string) string {
	q := url.Values{"secret": {secret}, "issuer": {issuer}, "algorithm": {"SHA1"}, "digits": {"6"}, "period": {"30"}}
	return "otpauth://totp/" + url.PathEscape(issuer+":"+account) + "?" + q.Encode()
}

// TOTPCode computes the RFC 6238 code (HMAC-SHA1, 6 digits) for a time step.
func TOTPCode(secret string, counter uint64) (string, error) {
	key, err := b32.DecodeString(strings.ToUpper(strings.TrimSpace(secret)))
	if err != nil || len(key) == 0 {
		return "", fmt.Errorf("invalid TOTP secret")
	}
	var msg [8]byte
	binary.BigEndian.PutUint64(msg[:], counter)
	m := hmac.New(sha1.New, key)
	m.Write(msg[:])
	sum := m.Sum(nil)
	off := sum[len(sum)-1] & 0x0f
	v := binary.BigEndian.Uint32(sum[off:off+4]) & 0x7fffffff
	return fmt.Sprintf("%0*d", totpDigits, v%1000000), nil
}

// VerifyTOTP checks code against the current time step and its two neighbours (clock drift).
// A step at or before last was already used and is refused, so a code works only once.
// It returns the step that matched.
func VerifyTOTP(secret, code string, now time.Time, last uint64) (uint64, bool) {
	code = strings.ReplaceAll(strings.TrimSpace(code), " ", "")
	if len(code) != totpDigits {
		return 0, false
	}
	cur := uint64(now.Unix()) / totpPeriod
	for _, c := range []uint64{cur, cur - 1, cur + 1} {
		if c <= last {
			continue
		}
		want, err := TOTPCode(secret, c)
		if err == nil && subtle.ConstantTimeCompare([]byte(want), []byte(code)) == 1 {
			return c, true
		}
	}
	return 0, false
}

// ------------------------------------------------------------------ recovery codes

func normRecovery(code string) string {
	return strings.ToLower(strings.NewReplacer(" ", "", "-", "").Replace(strings.TrimSpace(code)))
}

// HashRecovery is how a recovery code is stored. The codes are random (50 bits), so a plain
// hash is enough; they are single-use and removed once spent.
func HashRecovery(code string) string {
	sum := sha256.Sum256([]byte("wgdash-recovery:" + normRecovery(code)))
	return hex.EncodeToString(sum[:])
}

// LooksLikeRecovery tells a recovery code from a 6-digit TOTP code.
func LooksLikeRecovery(code string) bool { return len(normRecovery(code)) == 10 }

// NewRecoveryCodes returns n codes to show once ("abcde-fghij") and the hashes to store.
func NewRecoveryCodes(n int) (plain, hashes []string) {
	for i := 0; i < n; i++ {
		s := strings.ToLower(b32.EncodeToString(randBytes(7)))[:10]
		code := s[:5] + "-" + s[5:]
		plain = append(plain, code)
		hashes = append(hashes, HashRecovery(code))
	}
	return
}
