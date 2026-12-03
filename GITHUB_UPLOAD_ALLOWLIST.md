# Reviewed GitHub source allowlist

This is the source scope reviewed for upload. Stage only explicit paths from this list and inspect the staged names and content before pushing.

## Include

- `server.js`, `vercel.json`, `.vercelignore`, `package.json`, `package-lock.json`, `.gitignore`, `.env.example`, `GITHUB_UPLOAD_ALLOWLIST.md`
- `backend/**`, `assets/**` (including the generated Blob browser bundle), `views/**`, `pwa/**`
- `database/migrations/**` and non-secret database schema/source files
- `docs/**`, `RAG/**`, `scripts/**`, `tests/**`, `PROJECT_STRUCTURE.md`

## Exclude

- `.env` and every real environment file; `.env.example` is the only allowed env file
- `node_modules/**`, `.vercel/**`, build output, logs, temp files, browser profiles, and local IDE settings
- `assets/uploads/**`, any customer/employee/exported data, and any database dump or local database file
- root files named `{` and `null` (unclassified artifacts; do not upload)
- `.vscode/launch.json` until its machine-specific path has been removed or replaced

Before pushing, use explicit source paths, run `git diff --cached --check`, inspect staged names with `git diff --cached --name-status`, and inspect staged content for credentials and personal data. Keep `.vscode/launch.json`, real environment files, uploads, database dumps, and unclassified root artifacts out of Git.
