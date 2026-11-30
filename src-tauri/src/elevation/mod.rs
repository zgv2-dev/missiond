pub mod terrarium;

use thiserror::Error;

#[derive(Debug, Error)]
pub enum ElevError {
    #[error("PNG decode error: {0}")]
    Png(String),
    #[error("Cache error: {0}")]
    Cache(#[from] crate::cache::CacheError),
    #[error("IO error: {0}")]
    Io(#[from] std::io::Error),
}
