import { useState } from "react";
import {
  Archive,
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  Cloud,
  CloudUpload,
  FolderGit2,
  GitBranch,
  Globe,
  Play,
  Plus,
  Settings2,
  Trash2,
  Upload,
} from "lucide-react";
import type {
  BranchInfo,
  RecentRepository,
  RemoteInfo,
  StashEntry,
} from "../../shared/types";
import type { PublishModalTab } from "../remotes/PublishRepoModal";

interface SidebarProps {
  width?: number;
  repoPath: string;
  branches: BranchInfo[];
  remotes: RemoteInfo[];
  stashes: StashEntry[];
  recent: RecentRepository[];
  busy: boolean;
  onCheckout: (branchName: string) => void;
  onNewBranch: () => void;
  onManageRemotes: (tab?: PublishModalTab) => void;
  onBranchContextMenu?: (branch: BranchInfo, x: number, y: number) => void;
  onStashApply: (index: number) => void;
  onStashPop: (index: number) => void;
  onStashDrop: (stash: StashEntry) => void;
  onOpenRecent: (path: string) => void;
}

export function Sidebar({
  width = 240,
  repoPath,
  branches,
  remotes,
  stashes,
  recent,
  busy,
  onCheckout,
  onNewBranch,
  onManageRemotes,
  onBranchContextMenu,
  onStashApply,
  onStashPop,
  onStashDrop,
  onOpenRecent,
}: SidebarProps) {
  const [stashesOpen, setStashesOpen] = useState(true);
  const localBranches = branches.filter((b) => !b.isRemote);
  const remoteBranches = branches.filter((b) => b.isRemote);

  return (
    <aside
      style={{ width }}
      className="flex h-full shrink-0 flex-col bg-surface-2 text-xs select-none"
    >
      <div className="flex-1 overflow-y-auto px-2 py-3 space-y-5">
        {/* Local Branches */}
        <section>
          <div className="mb-1.5 flex items-center justify-between px-2 text-[11px] font-semibold uppercase tracking-wider text-tx-muted">
            <span>Local ({localBranches.length})</span>
            <button
              type="button"
              onClick={onNewBranch}
              disabled={busy}
              title="Create new branch"
              aria-label="Create new branch"
              className="rounded p-0.5 text-tx-muted hover:bg-surface-hover hover:text-[var(--accent-emerald-fg)] disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
          <ul className="space-y-0.5">
            {localBranches.map((branch) => (
              <li key={branch.name}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (!branch.isHead) onCheckout(branch.name);
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    onBranchContextMenu?.(branch, e.clientX, e.clientY);
                  }}
                  className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors ${
                    branch.isHead
                      ? "bg-[var(--accent-emerald-bg)] font-medium text-[var(--accent-emerald-fg)]"
                      : "text-tx-secondary hover:bg-surface-hover"
                  }`}
                >
                  {branch.isHead ? (
                    <Check className="h-3.5 w-3.5 shrink-0 text-[var(--accent-emerald-fg)]" />
                  ) : (
                    <GitBranch className="h-3.5 w-3.5 shrink-0 text-tx-dim" />
                  )}
                  <span className="flex-1 truncate">{branch.name}</span>
                  {(branch.ahead > 0 || branch.behind > 0) && (
                    <span className="flex items-center gap-1 text-[10px] text-tx-muted">
                      {branch.ahead > 0 && (
                        <span className="flex items-center text-[var(--accent-emerald-fg)]">
                          <ArrowUp className="h-2.5 w-2.5" />
                          {branch.ahead}
                        </span>
                      )}
                      {branch.behind > 0 && (
                        <span className="flex items-center text-[var(--accent-amber-fg)]">
                          <ArrowDown className="h-2.5 w-2.5" />
                          {branch.behind}
                        </span>
                      )}
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </section>

        {/* Remotes & Remote Branches */}
        <section>
          <div className="mb-1.5 flex items-center justify-between px-2 text-[11px] font-semibold uppercase tracking-wider text-tx-muted">
            <span>Remotes ({remotes.length})</span>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                onManageRemotes(remotes.length === 0 ? "connect" : "manage")
              }
              title={
                remotes.length === 0
                  ? "Connect or publish remote repository"
                  : "Manage Git remotes"
              }
              aria-label="Manage Git remotes"
              className="rounded p-0.5 text-tx-muted hover:bg-surface-hover hover:text-[var(--accent-sky-fg)] disabled:opacity-40"
            >
              {remotes.length === 0 ? (
                <Plus className="h-3.5 w-3.5" />
              ) : (
                <Settings2 className="h-3.5 w-3.5" />
              )}
            </button>
          </div>

          {remotes.length === 0 ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => onManageRemotes("connect")}
              className="flex w-full items-center gap-2 rounded-lg border border-dashed border-border-subtle px-2.5 py-2 text-left text-[11px] text-tx-muted transition-colors hover:border-border-strong hover:bg-surface-hover hover:text-tx-primary disabled:opacity-40"
            >
              <CloudUpload className="h-3.5 w-3.5 shrink-0 text-[var(--accent-emerald-fg)]" />
              <span className="truncate">Connect or Publish Remote...</span>
            </button>
          ) : (
            <div className="space-y-1.5">
              <ul className="space-y-0.5">
                {remotes.map((remote) => (
                  <li key={remote.name}>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onManageRemotes("manage")}
                      title={`${remote.name} → ${remote.pushUrl} (click to edit)`}
                      className="flex w-full items-center justify-between gap-1.5 rounded-md px-2 py-1 text-left text-tx-secondary transition-colors hover:bg-surface-hover"
                    >
                      <span className="flex min-w-0 items-center gap-1.5">
                        <Globe className="h-3 w-3 shrink-0 text-[var(--accent-emerald-fg)]" />
                        <span className="truncate font-semibold">{remote.name}</span>
                      </span>
                      <span className="max-w-28 truncate font-mono-code text-[10px] text-tx-dim">
                        {remote.pushUrl}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>

              {remoteBranches.length > 0 && (
                <ul className="space-y-0.5 border-t border-row-divider pt-1">
                  {remoteBranches.map((branch) => (
                    <li key={branch.name}>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onCheckout(branch.name)}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          onBranchContextMenu?.(branch, e.clientX, e.clientY);
                        }}
                        title={`Checkout ${branch.name}`}
                        className="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-tx-muted transition-colors hover:bg-surface-hover hover:text-tx-primary"
                      >
                        <Cloud className="h-3.5 w-3.5 shrink-0 text-[var(--accent-sky-fg)]" />
                        <span className="truncate">{branch.name}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>

        {/* Stashes (collapsible) */}
        <section>
          <button
            type="button"
            onClick={() => setStashesOpen((o) => !o)}
            aria-expanded={stashesOpen}
            className="mb-1.5 flex w-full items-center gap-1 px-2 text-[11px] font-semibold uppercase tracking-wider text-tx-muted hover:text-tx-primary"
          >
            {stashesOpen ? (
              <ChevronDown className="h-3 w-3 shrink-0" />
            ) : (
              <ChevronRight className="h-3 w-3 shrink-0" />
            )}
            <span>Stashes ({stashes.length})</span>
          </button>
          {stashesOpen &&
            (stashes.length === 0 ? (
              <p className="px-2 py-1 text-[11px] text-tx-dim">No stashes saved.</p>
            ) : (
              <ul className="space-y-0.5">
                {stashes.map((stash) => (
                  <li
                    key={`${stash.index}:${stash.oid}`}
                    className="group flex items-center gap-1.5 rounded-md px-2 py-1 text-tx-secondary hover:bg-surface-hover"
                    title={`stash@{${stash.index}}: ${stash.message}`}
                  >
                    <Archive className="h-3.5 w-3.5 shrink-0 text-[var(--accent-amber-fg)]" />
                    <span className="min-w-0 flex-1 truncate">{stash.message}</span>
                    <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onStashApply(stash.index)}
                        title="Apply stash (keep in list)"
                        aria-label={`Apply stash ${stash.index}`}
                        className="rounded p-0.5 text-tx-muted hover:bg-[var(--accent-sky-bg)] hover:text-[var(--accent-sky-fg)]"
                      >
                        <Play className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onStashPop(stash.index)}
                        title="Pop stash (apply and drop)"
                        aria-label={`Pop stash ${stash.index}`}
                        className="rounded p-0.5 text-tx-muted hover:bg-[var(--accent-emerald-bg)] hover:text-[var(--accent-emerald-fg)]"
                      >
                        <Upload className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onStashDrop(stash)}
                        title="Drop stash"
                        aria-label={`Drop stash ${stash.index}`}
                        className="rounded p-0.5 text-tx-muted hover:bg-[var(--accent-rose-bg)] hover:text-[var(--accent-rose-fg)]"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            ))}
        </section>

        {/* Recent Repositories */}
        {recent.length > 1 && (
          <section>
            <div className="mb-1.5 px-2 text-[11px] font-semibold uppercase tracking-wider text-tx-muted">
              Recent Repos
            </div>
            <ul className="space-y-0.5">
              {recent
                .filter((r) => r.path !== repoPath)
                .slice(0, 6)
                .map((repo) => (
                  <li key={repo.path}>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onOpenRecent(repo.path)}
                      title={repo.path}
                      className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-tx-muted hover:bg-surface-hover hover:text-tx-primary"
                    >
                      <FolderGit2 className="h-3.5 w-3.5 shrink-0 text-tx-dim" />
                      <span className="truncate">{repo.name}</span>
                    </button>
                  </li>
                ))}
            </ul>
          </section>
        )}
      </div>
    </aside>
  );
}
