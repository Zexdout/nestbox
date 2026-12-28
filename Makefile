GO ?= $(HOME)/sdk/go/bin/go
ifeq ($(wildcard $(GO)),)
GO := go
endif

.PHONY: all setup web nestbox test dist fetch-kiwix fetch-zim fetch-maps fetch-preparedness fetch-media fetch-lite run copy-drive copy-drive-lite public-download lite

all: nestbox

setup: fetch-kiwix fetch-zim fetch-maps nestbox

web:
	cd web && npm ci && npm run build
	rm -rf cmd/nestbox/dist
	cp -R web/dist cmd/nestbox/dist

nestbox: web
	mkdir -p bin
	CGO_ENABLED=0 $(GO) build -o bin/Nestbox ./cmd/nestbox

test:
	$(GO) test ./...

fetch-kiwix:
	./scripts/fetch-kiwix.sh

fetch-zim:
	./scripts/fetch-zim.sh

fetch-maps:
	./scripts/fetch-maps.sh

fetch-preparedness:
	./scripts/fetch-preparedness.sh

fetch-media:
	./scripts/fetch-media.sh

fetch-lite:
	./scripts/fetch-lite.sh

lite: fetch-lite dist

run: nestbox
	./bin/Nestbox

dist: web
	./packaging/assemble.sh

copy-drive:
	VOLUME="$(VOLUME)" SOURCE="$(SOURCE)" ./packaging/copy-to-drive.sh

copy-drive-lite:
	VOLUME="$(VOLUME)" ./packaging/copy-lite-to-drive.sh

public-download: dist
	SOURCE="$(SOURCE)" OUT="$(OUT)" ./packaging/make-public-download.sh
