pub mod sqlite;

use thiserror::Error;

#[derive(Debug, Error)]
pub enum CacheError {
    #[error("SQLite error: {0}")]
    Sqlite(#[from] rusqlite::Error),
    #[error("HTTP error: {0}")]
    Http(#[from] reqwest::Error),
    #[error("Upstream returned status {0}")]
    UpstreamStatus(u16),
    #[error("Unknown tile style: {0}")]
    UnknownStyle(String),
    #[error("IO error: {0}")]
    Io(#[from] std::io::Error),
}
