package config

import "testing"

func TestRejectNonLocalBind(t *testing.T) {
	cfg := Defaults()
	cfg.Bind = "0.0.0.0"
	if err := cfg.validateBind(); err == nil {
		t.Fatal("expected bind 0.0.0.0 to be rejected")
	}
	cfg.Bind = "127.0.0.1"
	if err := cfg.validateBind(); err != nil {
		t.Fatal(err)
	}
}
