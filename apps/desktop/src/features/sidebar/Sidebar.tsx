import { useState } from "react";
import {
  Archive,
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  Cloud,
  FolderGit2,
  GitBranch,
  Play,
  Plus,
  Trash2,
  Upload,
} from "lucide-react";
import type { BranchInfo, RecentRepository, StashEntry } from "../../shared/types";

interface SidebarProps {
  width?: number;
  repoPath: string;
  branches: BranchInfo[];
  stashes: StashEntry[];
  recent: RecentRepository[];
  busy: boolean;
  onCheckout: (branchName: string) => void;
  onNewBranch: () => void;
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
  stashes,
  recent,
  busy,
  onCheckout,
  onNewBranch,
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
      className="flex h-full shrink-0 flex-col bg-[#10161f] text-xs select-none"
    >
      <div className="flex-1 overflow-y-auto px-2 py-3 space-y-5">
        {/* Local Branches */}
        <section>
          <div className="mb-1.5 flex items-center justify-between px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            <span>Local ({localBranches.length})</span>
            <button
              type="button"
              onClick={onNewBranch}
              disabled={busy}
              title="Create new branch"
              aria-label="Create new branch"
              className="rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-emerald-400 disabled:opacity-40"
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
                      ? "bg-emerald-500/15 font-medium text-emerald-300"
                      : "text-slate-300 hover:bg-slate-800/80"
                  }`}
                >
                  {branch.isHead ? (
                    <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  ) : (
                    <GitBranch className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                  )}
                  <span className="truncate flex-1">{branch.name}</span>
                  {(branch.ahead > 0 || branch.behind > 0) && (
                    <span className="flex items-center gap-1 text-[10px] text-slate-400">
                      {branch.ahead > 0 && (
                        <span className="flex items-center text-emerald-400">
                          <ArrowUp className="h-2.5 w-2.5" />
                          {branch.ahead}
                        </span>
                      )}
                      {branch.behind > 0 && (
                        <span className="flex items-center text-amber-400">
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

        {/* Remote Branches */}
        {remoteBranches.length > 0 && (
          <section>
            <div className="mb-1.5 px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Remotes ({remoteBranches.length})
            </div>
            <ul className="space-y-0.5">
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
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-slate-400 transition-colors hover:bg-slate-800/80 hover:text-slate-200"
                  >
                    <Cloud className="h-3.5 w-3.5 shrink-0 text-sky-500/70" />
                    <span className="truncate">{branch.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Stashes (collapsible) */}
        <section>
          <button
            type="button"
            onClick={() => setStashesOpen((o) => !o)}
            aria-expanded={stashesOpen}
            className="mb-1.5 flex w-full items-center gap-1 px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400 hover:text-slate-200"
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
              <p className="px-2 py-1 text-[11px] text-slate-500">No stashes saved.</p>
            ) : (
              <ul className="space-y-0.5">
                {stashes.map((stash) => (
                  <li
                    key={`${stash.index}:${stash.oid}`}
                    className="group flex items-center gap-1.5 rounded-md px-2 py-1 text-slate-300 hover:bg-slate-800/70"
                    title={`stash@{${stash.index}}: ${stash.message}`}
                  >
                    <Archive className="h-3.5 w-3.5 shrink-0 text-amber-400/80" />
                    <span className="min-w-0 flex-1 truncate">{stash.message}</span>
                    <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onStashApply(stash.index)}
                        title="Apply stash (keep in list)"
                        aria-label={`Apply stash ${stash.index}`}
                        className="rounded p-0.5 text-slate-400 hover:bg-sky-500/20 hover:text-sky-300"
                      >
                        <Play className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onStashPop(stash.index)}
                        title="Pop stash (apply and drop)"
                        aria-label={`Pop stash ${stash.index}`}
                        className="rounded p-0.5 text-slate-400 hover:bg-emerald-500/20 hover:text-emerald-300"
                      >
                        <Upload className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onStashDrop(stash)}
                        title="Drop stash"
                        aria-label={`Drop stash ${stash.index}`}
                        className="rounded p-0.5 text-slate-400 hover:bg-rose-500/20 hover:text-rose-300"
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
            <div className="mb-1.5 px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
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
                      className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-slate-400 hover:bg-slate-800/80 hover:text-slate-200"
                    >
                      <FolderGit2 className="h-3.5 w-3.5 shrink-0 text-slate-500" />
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
