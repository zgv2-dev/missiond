pub mod geodesic;
pub mod mgrs;

use thiserror::Error;

#[derive(Debug, Error)]
pub enum GeoError {
    #[error("Latitude {0} out of MGRS bounds (-80.0 to 84.0)")]
    LatitudeOutOfRange(f64),
    #[error("Longitude {0} out of bounds (-180.0 to 180.0)")]
    LongitudeOutOfRange(f64),
    #[error("Invalid MGRS precision {0}; expected 1..=5")]
    InvalidPrecision(u8),
    #[error("Invalid MGRS string: {0}")]
    InvalidMgrs(String),
}
