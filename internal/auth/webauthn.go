package auth

// A small WebAuthn relying party: just what a single-admin dashboard needs.
//
//   - Attestation is not checked ("none"): we do not care which authenticator model is used,
//     only that later sign-ins come from the same key.
//   - User verification (PIN / biometric) is required, so a passkey is two factors by itself.
//   - Algorithms: ES256 (every passkey provider) and RS256 (some Windows Hello TPMs).
//
// The browser binds each response to the page origin; CheckOrigin enforces that the origin is
// the host the request came to, and the rpId hash ties it to the host the key was made for.

import (
	"bytes"
	"crypto"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/subtle"
	"crypto/x509"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"math/big"
	"net"
	"net/url"
	"strings"
)

var b64u = base64.RawURLEncoding

// B64 encodes bytes the way WebAuthn JSON does (base64url, no padding).
func B64(b []byte) string { return b64u.EncodeToString(b) }

// UnB64 decodes base64url with or without padding.
func UnB64(s string) ([]byte, error) { return b64u.DecodeString(strings.TrimRight(s, "=")) }

// NewChallenge returns a random challenge, base64url encoded.
func NewChallenge() string { return B64(randBytes(32)) }

// RPID derives the relying-party id (the bare hostname) from a request's Host header.
// IP addresses cannot be relying parties.
func RPID(host string) (string, error) {
	h := host
	if hh, _, err := net.SplitHostPort(host); err == nil {
		h = hh
	}
	h = strings.ToLower(strings.TrimSuffix(strings.Trim(h, "[]"), "."))
	if h == "" || net.ParseIP(h) != nil {
		return "", errors.New("Passkeys need a hostname. Open the dashboard by name, or through http://localhost with an SSH tunnel, not by IP address.")
	}
	return h, nil
}

// CheckOrigin reports whether a clientData origin is this dashboard as reached through host:
// same host and port, over HTTPS (plain HTTP is a secure context only on localhost).
func CheckOrigin(origin, host string) bool {
	u, err := url.Parse(origin)
	if err != nil || !strings.EqualFold(u.Host, host) {
		return false
	}
	name := strings.ToLower(u.Hostname())
	return u.Scheme == "https" || (u.Scheme == "http" && (name == "localhost" || strings.HasSuffix(name, ".localhost")))
}

type clientData struct {
	Type        string `json:"type"`
	Challenge   string `json:"challenge"`
	Origin      string `json:"origin"`
	CrossOrigin bool   `json:"crossOrigin"`
}

func checkClientData(raw []byte, typ, challenge, host string) error {
	var cd clientData
	if err := json.Unmarshal(raw, &cd); err != nil {
		return errors.New("malformed client data")
	}
	if cd.Type != typ {
		return errors.New("unexpected ceremony type")
	}
	if subtle.ConstantTimeCompare([]byte(cd.Challenge), []byte(challenge)) != 1 {
		return errors.New("challenge mismatch")
	}
	if cd.CrossOrigin || !CheckOrigin(cd.Origin, host) {
		return fmt.Errorf("origin %q is not this dashboard", cd.Origin)
	}
	return nil
}

const (
	flagUP = 0x01 // user present
	flagUV = 0x04 // user verified
	flagAT = 0x40 // attested credential data included
)

type authData struct {
	flags     byte
	signCount uint32
	rest      []byte // attested credential data and extensions
}

func parseAuthData(b []byte, rpID string) (authData, error) {
	if len(b) < 37 {
		return authData{}, errors.New("authenticator data too short")
	}
	want := sha256.Sum256([]byte(rpID))
	if subtle.ConstantTimeCompare(b[:32], want[:]) != 1 {
		return authData{}, errors.New("passkey belongs to a different site")
	}
	ad := authData{flags: b[32], signCount: binary.BigEndian.Uint32(b[33:37]), rest: b[37:]}
	if ad.flags&flagUP == 0 || ad.flags&flagUV == 0 {
		return authData{}, errors.New("the authenticator did not verify the user (PIN or biometric required)")
	}
	return ad, nil
}

// Credential is what the server keeps for a registered passkey.
type Credential struct {
	ID        string // base64url credential id
	PublicKey string // base64 PKIX (DER) public key
	SignCount uint32
}

// VerifyRegistration checks a navigator.credentials.create() response and extracts the new key.
func VerifyRegistration(clientDataJSON, attestationObject []byte, challenge, host, rpID string) (Credential, error) {
	if err := checkClientData(clientDataJSON, "webauthn.create", challenge, host); err != nil {
		return Credential{}, err
	}
	v, _, err := cborDecode(attestationObject, 0)
	if err != nil {
		return Credential{}, errors.New("malformed attestation")
	}
	m, _ := v.(map[any]any)
	raw, _ := m["authData"].([]byte)
	ad, err := parseAuthData(raw, rpID)
	if err != nil {
		return Credential{}, err
	}
	if ad.flags&flagAT == 0 || len(ad.rest) < 18 {
		return Credential{}, errors.New("no credential in the response")
	}
	idLen := int(binary.BigEndian.Uint16(ad.rest[16:18]))
	if idLen == 0 || idLen > 1023 || len(ad.rest) < 18+idLen {
		return Credential{}, errors.New("bad credential id")
	}
	id := ad.rest[18 : 18+idLen]
	key, _, err := cborDecode(ad.rest[18+idLen:], 0)
	if err != nil {
		return Credential{}, errors.New("malformed public key")
	}
	pub, err := coseKey(key)
	if err != nil {
		return Credential{}, err
	}
	der, err := x509.MarshalPKIXPublicKey(pub)
	if err != nil {
		return Credential{}, err
	}
	return Credential{ID: B64(id), PublicKey: base64.StdEncoding.EncodeToString(der), SignCount: ad.signCount}, nil
}

// VerifyAssertion checks a navigator.credentials.get() response against a stored credential
// and returns the authenticator's new signature counter.
func VerifyAssertion(c Credential, clientDataJSON, authenticatorData, signature []byte, challenge, host, rpID string) (uint32, error) {
	if err := checkClientData(clientDataJSON, "webauthn.get", challenge, host); err != nil {
		return 0, err
	}
	ad, err := parseAuthData(authenticatorData, rpID)
	if err != nil {
		return 0, err
	}
	der, err := base64.StdEncoding.DecodeString(c.PublicKey)
	if err != nil {
		return 0, errors.New("stored key is corrupt")
	}
	pub, err := x509.ParsePKIXPublicKey(der)
	if err != nil {
		return 0, errors.New("stored key is corrupt")
	}
	cdHash := sha256.Sum256(clientDataJSON)
	digest := sha256.Sum256(append(append([]byte{}, authenticatorData...), cdHash[:]...))
	switch k := pub.(type) {
	case *ecdsa.PublicKey:
		if !ecdsa.VerifyASN1(k, digest[:], signature) {
			return 0, errors.New("signature does not match")
		}
	case *rsa.PublicKey:
		if rsa.VerifyPKCS1v15(k, crypto.SHA256, digest[:], signature) != nil {
			return 0, errors.New("signature does not match")
		}
	default:
		return 0, errors.New("unsupported key type")
	}
	// Counters detect cloned authenticators. Synced passkeys always report 0, which is fine.
	if (ad.signCount != 0 || c.SignCount != 0) && ad.signCount <= c.SignCount {
		return 0, errors.New("signature counter went backwards – this passkey may have been copied")
	}
	return ad.signCount, nil
}

// coseKey converts a COSE_Key map (RFC 9052) to a Go public key.
func coseKey(v any) (crypto.PublicKey, error) {
	m, ok := v.(map[any]any)
	if !ok {
		return nil, errors.New("malformed public key")
	}
	kty, _ := m[int64(1)].(int64)
	alg, _ := m[int64(3)].(int64)
	switch {
	case kty == 2 && alg == -7: // EC2, ES256
		crv, _ := m[int64(-1)].(int64)
		x, _ := m[int64(-2)].([]byte)
		y, _ := m[int64(-3)].([]byte)
		if crv != 1 || len(x) != 32 || len(y) != 32 {
			return nil, errors.New("unsupported elliptic curve")
		}
		// parsing rejects points that are not on the curve
		return ecdsa.ParseUncompressedPublicKey(elliptic.P256(), append(append([]byte{4}, x...), y...))
	case kty == 3 && alg == -257: // RSA, RS256
		n, _ := m[int64(-1)].([]byte)
		e, _ := m[int64(-2)].([]byte)
		if len(n) < 256 || len(n) > 1024 || len(e) == 0 || len(e) > 4 {
			return nil, errors.New("unsupported RSA key")
		}
		exp := int(new(big.Int).SetBytes(e).Int64())
		if exp < 3 || exp%2 == 0 {
			return nil, errors.New("unsupported RSA key")
		}
		return &rsa.PublicKey{N: new(big.Int).SetBytes(n), E: exp}, nil
	}
	return nil, errors.New("this authenticator uses an unsupported algorithm (need ES256 or RS256)")
}

// ------------------------------------------------------------------ minimal CBOR

// cborDecode reads one definite-length CBOR item (RFC 8949) and returns the rest of the input.
// Integers decode to int64, byte strings to []byte, text to string, arrays to []any and maps
// to map[any]any. That covers attestation objects and COSE keys.
func cborDecode(b []byte, depth int) (any, []byte, error) {
	bad := errors.New("cbor: malformed input")
	if depth > 8 || len(b) == 0 {
		return nil, nil, bad
	}
	major, info := b[0]>>5, b[0]&0x1f
	b = b[1:]
	var n uint64
	switch {
	case info < 24:
		n = uint64(info)
	case info >= 24 && info <= 27:
		size := 1 << (info - 24)
		if len(b) < size {
			return nil, nil, bad
		}
		for _, c := range b[:size] {
			n = n<<8 | uint64(c)
		}
		b = b[size:]
	default:
		return nil, nil, bad // indefinite lengths are not allowed in CTAP2 canonical CBOR
	}
	switch major {
	case 0, 1:
		if n > 1<<62 {
			return nil, nil, bad
		}
		if major == 1 {
			return -1 - int64(n), b, nil
		}
		return int64(n), b, nil
	case 2, 3:
		if n > uint64(len(b)) {
			return nil, nil, bad
		}
		if major == 3 {
			return string(b[:n]), b[n:], nil
		}
		return bytes.Clone(b[:n]), b[n:], nil
	case 4:
		if n > uint64(len(b)) {
			return nil, nil, bad
		}
		out := make([]any, 0, n)
		for i := uint64(0); i < n; i++ {
			v, rest, err := cborDecode(b, depth+1)
			if err != nil {
				return nil, nil, err
			}
			out, b = append(out, v), rest
		}
		return out, b, nil
	case 5:
		if n > uint64(len(b)) {
			return nil, nil, bad
		}
		out := make(map[any]any, n)
		for i := uint64(0); i < n; i++ {
			k, rest, err := cborDecode(b, depth+1)
			if err != nil {
				return nil, nil, err
			}
			switch k.(type) {
			case int64, string:
			default:
				return nil, nil, bad
			}
			v, rest2, err := cborDecode(rest, depth+1)
			if err != nil {
				return nil, nil, err
			}
			out[k], b = v, rest2
		}
		return out, b, nil
	case 6: // tag: ignore it and return the tagged item
		return cborDecode(b, depth+1)
	default: // simple values and floats: not needed, but must be skipped correctly
		if info < 24 || info == 24 {
			return nil, b, nil
		}
		return nil, b, nil // the 2/4/8 payload bytes were consumed above
	}
}
