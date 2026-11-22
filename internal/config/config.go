package config

import (
	"encoding/json"
	"fmt"
	"net"
	"os"
	"path/filepath"
)

type Config struct {
	Bind         string `json:"bind"`
	Port         int    `json:"port"`
	ContentRoot  string `json:"contentRoot"`
	OpenBrowser  bool   `json:"openBrowser"`
	Root         string `json:"-"`
	ContentDir   string `json:"-"`
}

func Defaults() Config {
	return Config{
		Bind:        "127.0.0.1",
		Port:        4780,
		ContentRoot: "content",
		OpenBrowser: true,
	}
}

func Load(root string) (Config, error) {
	cfg := Defaults()
	cfg.Root = root

	path := filepath.Join(root, "config", "nestbox.json")
	data, err := os.ReadFile(path)
	if err == nil {
		if err := json.Unmarshal(data, &cfg); err != nil {
			return cfg, fmt.Errorf("parse %s: %w", path, err)
		}
	} else if !os.IsNotExist(err) {
		return cfg, err
	}

	if err := cfg.validateBind(); err != nil {
		return cfg, err
	}
	if cfg.Port <= 0 || cfg.Port > 65535 {
		return cfg, fmt.Errorf("invalid port %d", cfg.Port)
	}
	if cfg.ContentRoot == "" {
		cfg.ContentRoot = "content"
	}
	if filepath.IsAbs(cfg.ContentRoot) {
		cfg.ContentDir = cfg.ContentRoot
	} else {
		cfg.ContentDir = filepath.Join(root, cfg.ContentRoot)
	}
	cfg.Root = root
	return cfg, nil
}

func (c Config) Addr() string {
	return net.JoinHostPort(c.Bind, fmt.Sprintf("%d", c.Port))
}

func (c Config) PublicURL() string {
	return fmt.Sprintf("http://%s", c.Addr())
}

func (c Config) validateBind() error {
	host := c.Bind
	if host == "localhost" || host == "127.0.0.1" || host == "::1" {
		return nil
	}
	ip := net.ParseIP(host)
	if ip != nil && ip.IsLoopback() {
		return nil
	}
	return fmt.Errorf("refusing to bind %q: Nestbox only listens on the local computer (127.0.0.1)", host)
}
