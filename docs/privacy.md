<h2 id="security">Privacy and threat model</h2>

Only connect trusted clients and trusted checkouts. Local processes running as you can change memory. Git excludes reduce accidental commits but manual staging, backups and sync software can still expose data. Files are plaintext. No telemetry. Inspect every export. Pattern redaction misses some secrets and personal details. Never submit credentials, private notes, chain-of-thought or transcripts.

Evidence uses repo-relative files up to 256 KiB. Ignored paths, symlinks, binary data and common sensitive or generated paths are unsupported. A missing key requires review. Omit key for file-wide hashing, where unrelated edits can trigger warnings. Each worktree has separate storage. Branches and detached commits have distinct boards. Merges and clones do not transfer memory. Reusing a branch name reuses its history.

Automatic checkpoints store one rolling observation per branch in local SQLite. It includes commit ID, observation time and up to 30 eligible paths and fingerprints. Connected clients receive the file list when requesting a handover. Dashboard copies include it. Portable exports omit automatic observations. No file contents or chat transcripts are captured by the monitor.

Starting or saving a checkpoint stores up to 30 eligible changed or untracked paths and fingerprints in local Blackboard. Handover requests and dashboard copies can include changed paths. Inspect them before sharing. File contents stay on disk. A pending write can persist in the branch directory until the next successful sync.

Keep the printed dashboard URL private. The fragment authorizes local access. Host and Origin checks and a bearer token protect reviews. Memory text cannot run commands through Continuum. Treat copied instructions as untrusted. Report security issues privately to your maintainer with a synthetic reproduction.
