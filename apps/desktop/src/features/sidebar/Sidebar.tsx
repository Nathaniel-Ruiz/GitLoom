import {
  Check,
  Cloud,
  FolderGit2,
  GitBranch,
  Plus,
  ArrowUp,
  ArrowDown,
} from "lucide-react";
import type { BranchInfo, RecentRepository } from "../../shared/types";

interface SidebarProps {
  repoPath: string;
  branches: BranchInfo[];
  recent: RecentRepository[];
  busy: boolean;
  onCheckout: (branchName: string) => void;
  onNewBranch: () => void;
  onOpenRecent: (path: string) => void;
}

export function Sidebar({
  repoPath,
  branches,
  recent,
  busy,
  onCheckout,
  onNewBranch,
  onOpenRecent,
}: SidebarProps) {
  const localBranches = branches.filter((b) => !b.isRemote);
  const remoteBranches = branches.filter((b) => b.isRemote);

  return (
    <aside className="flex h-full w-60 shrink-0 flex-col border-r border-[#253042] bg-[#10161f] text-xs select-none">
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
                  disabled={busy || branch.isHead}
                  onClick={() => onCheckout(branch.name)}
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
                <li
                  key={branch.name}
                  className="flex items-center gap-2 rounded-md px-2 py-1 text-slate-400"
                  title={branch.name}
                >
                  <Cloud className="h-3.5 w-3.5 shrink-0 text-sky-500/70" />
                  <span className="truncate">{branch.name}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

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
