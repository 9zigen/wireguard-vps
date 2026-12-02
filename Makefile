VERSION ?= $(shell git describe --tags --always --dirty 2>/dev/null || echo dev)
LDFLAGS := -s -w -X main.version=$(VERSION)
GOOS ?= linux
GOARCH ?= $(shell go env GOARCH)

.PHONY: all web build dist test dev clean

all: build

web/node_modules: web/package.json
	cd web && npm ci || npm install
	@touch $@

web: web/node_modules
	cd web && npm run build
	@touch web/dist/.gitkeep

## build: frontend + static Go binary with the dashboard embedded
build: web
	CGO_ENABLED=0 GOOS=$(GOOS) GOARCH=$(GOARCH) go build -trimpath -ldflags '$(LDFLAGS)' -o bin/wgdash ./cmd/wgdash

## dist: release tarballs for amd64 and arm64
dist: web
	@mkdir -p dist
	@for arch in amd64 arm64; do \
	  CGO_ENABLED=0 GOOS=linux GOARCH=$$arch go build -trimpath -ldflags '$(LDFLAGS)' -o dist/wgdash-$$arch/wgdash ./cmd/wgdash; \
	  cp deploy/install.sh deploy/wgdash.service README.md dist/wgdash-$$arch/; \
	  tar -C dist -czf dist/wgdash-$(VERSION)-linux-$$arch.tar.gz wgdash-$$arch; \
	done
	@ls -lh dist/*.tar.gz

test:
	go vet ./...
	go test ./...
	cd web && npm run typecheck

## dev: backend in dry-run on :8080 + Vite dev server on :5173 (proxying /api)
dev:
	WGDASH_DRY_RUN=1 WGDASH_STATE=./dev-state.json go run ./cmd/wgdash serve & \
	cd web && npm run dev

clean:
	rm -rf bin dist web/node_modules
	find web/dist -mindepth 1 ! -name .gitkeep -delete
