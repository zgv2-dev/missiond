pub mod autowp;
pub mod types;
pub mod wpl;

use thiserror::Error;

#[derive(Debug, Error)]
pub enum MissionError {
    #[error("Invalid QGC WPL header: expected 'QGC WPL 110'")]
    InvalidWplHeader,
    #[error("Malformed WPL line {line}: {reason}")]
    MalformedWplLine { line: usize, reason: String },
    #[error("Geo error: {0}")]
    Geo(#[from] crate::geo::GeoError),
    #[error("IO error: {0}")]
    Io(#[from] std::io::Error),
    #[error("Survey error: {0}")]
    Survey(String),
    #[error("Bulk MGRS generation error: {0}")]
    BulkMgrs(String),
}
