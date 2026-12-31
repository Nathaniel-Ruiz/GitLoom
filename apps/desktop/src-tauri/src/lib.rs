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
            let data_dir = app
                .path()
                .app_data_dir()
                .unwrap_or_else(|_| config_dir.clone());
            let config_file = config_dir.join("config.json");
            let ai_root_dir = data_dir.join("ai");
            let app_state = AppState::new(config_file, ai_root_dir);

            let log_handle = app.handle().clone();
            app_state.process_logger.set_listener(move |entry| {
                let _ = log_handle.emit("process:log", entry);
            });

            let ai_handle = app.handle().clone();
            app_state.ai_manager.set_progress_listener(move |progress| {
                let _ = ai_handle.emit("ai:download-progress", progress);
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
            commands::get_repo_insights,
            commands::delete_local_branch,
            commands::delete_merged_branches,
            commands::cherry_pick,
            commands::reset_to_commit,
            commands::get_reflog,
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
            commands::ai_get_status,
            commands::ai_set_tier,
            commands::ai_set_language,
            commands::ai_download_setup,
            commands::ai_stop_engine,
            commands::ai_generate_commit_message,
            commands::ai_suggest_conflict_resolution,
            commands::get_file_conflicts,
            commands::resolve_conflict_block,
            commands::list_pr_templates,
            commands::save_custom_pr_template,
            commands::delete_custom_pr_template,
            commands::compare_pr_branches,
            commands::ai_generate_pr_draft,
            commands::open_external_url,
        ])
        .run(tauri::generate_context!())
        .expect("error while running GitLoom");
}
