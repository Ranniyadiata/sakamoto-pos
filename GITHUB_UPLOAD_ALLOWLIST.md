# Reviewed GitHub source allowlist

This is the source scope reviewed for upload. Git status and the index still need a final check before the first commit; this file does not stage files.

## Include

- `server.js`, `vercel.json`, `package.json`, `package-lock.json`, `.gitignore`, `.env.example`, `GITHUB_UPLOAD_ALLOWLIST.md`
- `backend/**`, `assets/**` (including the generated Blob browser bundle), `views/**`, `pwa/**`
- `database/migrations/**` and non-secret database schema/source files
- `docs/**`, `RAG/**`, `scripts/**`, `tests/**`, `PROJECT_STRUCTURE.md`

## Exclude

- `.env` and every real environment file; `.env.example` is the only allowed env file
- `node_modules/**`, `.vercel/**`, build output, logs, temp files, browser profiles, and local IDE settings
- `assets/uploads/**`, any customer/employee/exported data, and any database dump or local database file
- root files named `{` and `null` (unclassified artifacts; do not upload)
- `.vscode/launch.json` until its machine-specific path has been removed or replaced

Before committing, use explicit source paths, run `git diff --check`, inspect staged names with `git diff --cached --name-status`, and inspect staged content for credentials and personal data. The current work intentionally does not stage anything.
