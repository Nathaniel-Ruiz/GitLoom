use std::path::Path;
use std::sync::Arc;

use domain::ProcessLogEntry;

use crate::ports::ProcessLogPort;

pub struct ActivityLogSlice {
    logger: Arc<dyn ProcessLogPort>,
}

impl ActivityLogSlice {
    pub fn new(logger: Arc<dyn ProcessLogPort>) -> Self {
        Self { logger }
    }

    pub fn list_logs(&self, repo_path: Option<&Path>) -> Vec<ProcessLogEntry> {
        self.logger.list_entries(repo_path)
    }

    pub fn clear_logs(&self) {
        self.logger.clear_entries();
    }
}
