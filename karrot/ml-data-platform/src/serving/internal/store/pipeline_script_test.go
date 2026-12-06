package store

import (
	"os"
	"path/filepath"
	"testing"
)

// readPipelineScript loads the Lua script the Kotlin pipeline uses to write a user's features.
// A contract test is only worth something against the real file, so a missing script fails the
// test instead of skipping it.
func readPipelineScript(t *testing.T) string {
	t.Helper()
	candidates := []string{
		filepath.Join("..", "..", "..", "pipeline", "src", "main", "resources", "lua", "feature_upsert.lua"),
		filepath.Join("src", "pipeline", "src", "main", "resources", "lua", "feature_upsert.lua"),
	}
	for _, candidate := range candidates {
		body, err := os.ReadFile(candidate)
		if err == nil {
			return string(body)
		}
	}
	t.Fatalf("pipeline Lua script not found; looked in %v (run tests from the repository checkout)", candidates)
	return ""
}
