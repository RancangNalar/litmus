# Litmus

Obsidian plugin. File Explorer rows get a gradient: left = base color (chosen, inherited), right = signal color (driven by a property).

## Project config
- Vault: `RancangNalarDigital/Projects/Litmus` in the owner's Obsidian vault (absolute path in `CLAUDE.local.md`, gitignored)
- Design docs: `Litmus Design.md` (source of truth for behavior), `Litmus Glossary.md` (use these words in code), `docs\adr\Litmus Decisions.md`
- Queue note: `Litmus Work Queue.md`
- Archive note: `Litmus Work Queue Archive.md`
- Row prefix: L
- Branch prefix: `feature/` (e.g. `feature/l2-file-color-import`)
- Build: `npm run build`
- Smoke test: `npm test`

## Rules
- Conventional Commits. No AI or Co-Authored-By attribution lines. Never push unless the owner asks.
- No em dashes in written copy.
- Work queues: follow the global `work-queue` skill.
- Never modify note contents or frontmatter. All state lives in plugin settings.
- This repo becomes public: no personal names, emails, account details or machine paths in any tracked file.
- No network calls, no runtime dependencies.
- Pure logic (no `obsidian` import) lives apart from Obsidian code and has unit tests. Explorer DOM access stays in one file.
- `demo-vault/` is the disposable test vault. Builds copy into it. Never deploy to the real vault unless asked.
