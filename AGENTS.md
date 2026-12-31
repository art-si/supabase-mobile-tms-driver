# Project Instructions

- 公共技能统一由 Pro 维护；`.agents/skills` 通过 `pnpm install` / `pnpm exec mobile-pro design --link` 链接到本仓锁定版本的 Pro，不在业务仓另装或复制。来源见 `node_modules/supabase-mobile-pro/skills-lock.json`。先读共享 `mobile-platform`，宿主业务与后端范围仍以本文件为准。
- uni-app/Vapor 实现用 `uniapp`、`project-code-quality` 和 `ponytail`；UI 先用 Apple Design / Impeccable，再用 `break-ui` 检查真实数据边界、`mobile-native` 检查触控/键盘/安全区。按实际目标端适配，并区分 H5、模拟器与真机证据。

- Make shared theme, font, button, and form style changes in the main repository under `supabase-mobile-pro/packages/mobile-core/src`. Use this app’s existing stylesheet and component directories for business-specific styles.
- Before creating, modifying, refactoring, or reviewing source code, first read and apply the local `project-code-quality` skill.
- Before creating, modifying, refactoring, reviewing, or visually auditing any user-facing page or component, first read and apply both the local `professional-ui-quality` and `web-design-guidelines` skills. Treat responsive layout, touch targets, complete UI states, overflow checks, accessibility, and real-browser visual verification as part of completion.
- Review UI against the local `apple-design` skill. For motion and gestures, also read `.agents/references/apple-fluid-interactions.md` in the matching `supabase-mobile-pro` checkout.
- Before any Supabase, database, schema, RLS, Storage, Auth, or API-provider task, first read the local `supabase` skill and verify that the Supabase MCP server is available for this project.
- This repository is scoped to Supabase project `ckbftoopuyophiebamwy` through `.mcp.json`.
- Expected MCP URL: `https://mcp.supabase.com/mcp?project_ref=ckbftoopuyophiebamwy&features=database,debugging,development,docs`.
- Prefer Supabase MCP `search_docs`, `execute_sql`, and `get_advisors` for database work. Verify every DDL/DML change with a read query.
- If Supabase MCP tools are unavailable, check `https://mcp.supabase.com/mcp` reachability. A `401` means the hosted MCP server is reachable; authenticate with Supabase OAuth and reload or start a new Codex task. Use the Supabase CLI only as a fallback.
- Android 和鸿蒙只用 uni-app x Vapor。分别运行 `pnpm build:android` 和 `pnpm build:harmony` 导出原生资源，构建失败时直接报错，不回退到 H5 或 Capacitor。
