pub mod command_cli;
pub mod hosting_http;
pub mod query_git2;
pub mod repo_files;

pub use command_cli::GitCliCommandAdapter;
pub use hosting_http::HttpRemoteHostingAdapter;
pub use query_git2::Git2QueryAdapter;
pub use repo_files::LocalRepoFileAdapter;
