mod commands;
mod state;
mod watcher;

use tauri::{Emitter, Manager};

use crate::state::AppState;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let config_dir = app
                .path()
                .app_config_dir()
                .unwrap_or_else(|_| std::env::temp_dir().join("gitloom"));
            let config_file = config_dir.join("config.json");
            let app_state = AppState::new(config_file);

            let handle = app.handle().clone();
            app_state.process_logger.set_listener(move |entry| {
                let _ = handle.emit("process:log", entry);
            });

            app.manage(app_state);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::list_recent_repositories,
            commands::open_repository,
            commands::init_repository,
            commands::get_repo_snapshot,
            commands::get_commit_graph,
            commands::get_commit_diff,
            commands::get_working_file_diff,
            commands::stage_file,
            commands::unstage_file,
            commands::stage_all,
            commands::unstage_all,
            commands::discard_file,
            commands::ignore_and_untrack,
            commands::purge_file_from_history,
            commands::create_commit,
            commands::create_commit_amend,
            commands::stage_hunk,
            commands::unstage_hunk,
            commands::create_branch,
            commands::checkout_branch,
            commands::merge_branch,
            commands::rebase_branch,
            commands::cherry_pick,
            commands::reset_to_commit,
            commands::stash_save,
            commands::stash_apply,
            commands::stash_pop,
            commands::stash_drop,
            commands::add_remote,
            commands::set_remote_url,
            commands::remove_remote,
            commands::publish_existing_remote,
            commands::create_and_publish_remote,
            commands::git_fetch,
            commands::git_pull,
            commands::git_push,
            commands::list_profiles,
            commands::save_profile,
            commands::delete_profile,
            commands::has_profile_token,
            commands::get_repo_profile,
            commands::assign_repo_profile,
            commands::get_git_preferences,
            commands::save_git_preferences,
            commands::list_process_logs,
            commands::clear_process_logs,
            commands::rescue_protected_branch_push,
        ])
        .run(tauri::generate_context!())
        .expect("error while running GitLoom");
}
