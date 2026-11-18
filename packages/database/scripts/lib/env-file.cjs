const fs = require("node:fs");

/**
 * Reads simple `KEY=value` lines from an env file into `environment`, without ever replacing a
 * variable that is already set. Shell-provided values therefore always take precedence.
 * Returns the names that were added, never their values.
 */
function loadEnvFileWithoutOverride(filePath, environment) {
  if (!fs.existsSync(filePath)) return [];
  const added = [];
  for (const line of fs.readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const separator = trimmed.indexOf("=");
    if (separator <= 0) continue;
    const key = trimmed.slice(0, separator).trim();
    if (environment[key] !== undefined) continue;
    let value = trimmed.slice(separator + 1).trim();
    if (
      value.length >= 2 &&
      ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'")))
    ) {
      value = value.slice(1, -1);
    }
    environment[key] = value;
    added.push(key);
  }
  return added;
}

module.exports = { loadEnvFileWithoutOverride };
