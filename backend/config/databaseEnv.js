function firstConfiguredValue() {
  for (const value of arguments) {
    const normalized = String(value == null ? "" : value).trim();
    if (normalized) return normalized;
  }
  return "";
}

function resolveDatabaseConfig(source) {
  const values = source || process.env;
  return {
    host: firstConfiguredValue(values.DB_HOST, values.TIDB_HOST) || "localhost",
    port: Number(firstConfiguredValue(values.DB_PORT, values.TIDB_PORT) || 3306),
    user: firstConfiguredValue(values.DB_USER, values.TIDB_USER) || "root",
    password: firstConfiguredValue(values.DB_PASSWORD, values.TIDB_PASSWORD),
    database: firstConfiguredValue(values.DB_NAME, values.TIDB_DATABASE) || "sakamoto",
    ssl: values.DB_SSL === "1",
    sslCa: String(values.DB_SSL_CA || "").replace(/\\n/g, "\n")
  };
}

function missingProductionDatabaseVariables(source) {
  const values = source || process.env;
  const missing = [];
  if (!firstConfiguredValue(values.DB_HOST, values.TIDB_HOST)) missing.push("DB_HOST or TIDB_HOST");
  if (!firstConfiguredValue(values.DB_USER, values.TIDB_USER)) missing.push("DB_USER or TIDB_USER");
  if (!firstConfiguredValue(values.DB_PASSWORD, values.TIDB_PASSWORD)) missing.push("DB_PASSWORD or TIDB_PASSWORD");
  if (!firstConfiguredValue(values.DB_NAME, values.TIDB_DATABASE)) missing.push("DB_NAME or TIDB_DATABASE");
  if (!firstConfiguredValue(values.DB_SSL)) missing.push("DB_SSL");
  return missing;
}

module.exports = { resolveDatabaseConfig, missingProductionDatabaseVariables };
