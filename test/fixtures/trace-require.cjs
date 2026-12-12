// Preloaded with `node -r`: on exit, prints whether the translate dependency was loaded.
process.on("exit", () => {
  const loaded = Object.keys(require.cache).some((id) => id.includes("google-translate-api"));
  process.stderr.write(`\nTRANSLATE_DEP_LOADED=${loaded}\n`);
});
