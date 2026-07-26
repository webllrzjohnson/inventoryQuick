// eslint-disable-next-line @typescript-eslint/no-require-imports
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);

// expo-sqlite on web ships a wasm build of SQLite.
config.resolver.assetExts.push("wasm");

// SharedArrayBuffer (used by the sqlite wasm worker) requires
// cross-origin isolation headers in dev.
config.server.enhanceMiddleware = (middleware) => {
  return (req, res, next) => {
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
    res.setHeader("Cross-Origin-Embedder-Policy", "credentialless");
    middleware(req, res, next);
  };
};

module.exports = config;
