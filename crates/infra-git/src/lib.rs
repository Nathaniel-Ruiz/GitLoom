pub mod command_cli;
pub mod hosting_http;
pub mod process_log;
pub mod query_git2;
pub mod repo_files;

pub use command_cli::GitCliCommandAdapter;
pub use hosting_http::HttpRemoteHostingAdapter;
pub use process_log::{InMemoryProcessLogger, sanitize_logged_text};
pub use query_git2::Git2QueryAdapter;
pub use repo_files::LocalRepoFileAdapter;
