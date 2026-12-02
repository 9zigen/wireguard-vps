// Package wgdash holds files from the repository root that are compiled into the binary.
package wgdash

import _ "embed"

// Changelog is CHANGELOG.md: the dashboard shows release notes from it.
//
//go:embed CHANGELOG.md
var Changelog string
