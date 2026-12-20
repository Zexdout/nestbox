package main

import (
	"context"
	"embed"
	"errors"
	"fmt"
	"io/fs"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"sync"
	"syscall"
	"time"

	"nestbox/internal/browser"
	"nestbox/internal/catalog"
	"nestbox/internal/config"
	"nestbox/internal/kiwix"
	"nestbox/internal/paths"
	"nestbox/internal/server"
)

//go:embed all:dist
var distFS embed.FS

func main() {
	server.LogToStdout()
	if err := run(); err != nil {
		log.Fatal(err)
	}
}

func run() error {
	root, err := paths.FindRoot()
	if err != nil {
		return err
	}
	cfg, err := config.Load(root)
	if err != nil {
		return err
	}

	ui, err := fs.Sub(distFS, "dist")
	if err != nil {
		return fmt.Errorf("embedded UI: %w", err)
	}

	books, err := catalog.Scan(cfg.ContentDir)
	if err != nil {
		return err
	}
	maps, err := catalog.ScanMaps(cfg.ContentDir)
	if err != nil {
		return err
	}
	media, err := catalog.ScanMedia(cfg.ContentDir)
	if err != nil {
		return err
	}

	fmt.Printf("\n  Nestbox — Plug in. Open. Know.\n")
	fmt.Printf("  Root: %s\n", root)
	fmt.Printf("  Library: %s\n", cfg.PublicURL())
	fmt.Printf("  This computer only. No internet required.\n\n")

	var kx *kiwix.Process
	bin := paths.KiwixBinary(root)
	zimFiles := catalog.ZIMPaths(books, cfg.ContentDir)
	if len(zimFiles) == 0 {
		log.Printf("no ZIM files in %s — Wikipedia reader will be unavailable until you add some", cfg.ContentDir)
	} else if _, err := os.Stat(bin); err != nil {
		log.Printf("kiwix-serve not found at %s — run scripts/fetch-kiwix.sh", bin)
	} else {
		kx, err = kiwix.Start(bin, zimFiles, os.Getpid())
		if err != nil {
			log.Printf("kiwix-serve failed: %v", err)
		} else {
			log.Printf("kiwix-serve attached on 127.0.0.1:%d (%d libraries)", kx.Port, len(zimFiles))
		}
	}

	ctx, stopSignals := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stopSignals()

	var once sync.Once
	shutdown := func() {
		once.Do(func() {
			stopSignals()
		})
	}

	if len(maps) > 0 {
		log.Printf("maps: %d region%s", len(maps), mapPlural(len(maps)))
	}
	if len(media) > 0 {
		log.Printf("public domain: %d collection%s", len(media), mapPlural(len(media)))
	}
	srv := server.New(cfg, ui, books, maps, media, kx, shutdown)

	errCh := make(chan error, 1)
	go func() {
		errCh <- srv.ListenAndServe()
	}()

	select {
	case err := <-errCh:
		_ = stopKiwix(kx)
		if err == nil || err == http.ErrServerClosed {
			return nil
		}
		return listenError(cfg.PublicURL(), err)
	case <-time.After(150 * time.Millisecond):
	}

	if cfg.OpenBrowser {
		if err := browser.Open(cfg.PublicURL()); err != nil {
			log.Printf("could not open browser: %v — open %s yourself", err, cfg.PublicURL())
		}
	}
	log.Printf("shut down from the browser, or press Ctrl+C")

	select {
	case err := <-errCh:
		_ = stopKiwix(kx)
		if err == nil || err == http.ErrServerClosed {
			return nil
		}
		return listenError(cfg.PublicURL(), err)
	case <-ctx.Done():
	}

	log.Printf("shutting down")
	shctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	_ = srv.Shutdown(shctx)
	_ = stopKiwix(kx)
	select {
	case err := <-errCh:
		if err == nil || err == http.ErrServerClosed {
			return nil
		}
		return err
	case <-time.After(2 * time.Second):
		return nil
	}
}

func listenError(url string, err error) error {
	if err == nil {
		return nil
	}
	var op *net.OpError
	msg := err.Error()
	if errors.As(err, &op) && op.Err != nil {
		msg = op.Err.Error()
	}
	if strings.Contains(msg, "address already in use") || strings.Contains(msg, "Only one usage of each socket address") {
		return fmt.Errorf("Nestbox is already running at %s. Open that page, or shut it down, then start Nestbox again", url)
	}
	return err
}

func stopKiwix(kx *kiwix.Process) error {
	if kx == nil {
		return nil
	}
	return kx.Stop()
}

func mapPlural(n int) string {
	if n == 1 {
		return ""
	}
	return "s"
}
