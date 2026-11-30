use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use super::GeoError;

// WGS84 Ellipsoid parameters
const WGS84_A: f64 = 6_378_137.0;
const WGS84_F: f64 = 1.0 / 298.257_223_563;
const WGS84_E2: f64 = WGS84_F * (2.0 - WGS84_F);
const WGS84_EP2: f64 = WGS84_E2 / (1.0 - WGS84_E2);
const UTM_K0: f64 = 0.9996;

const BAND_LETTERS: &[u8] = b"CDEFGHJKLMNPQRSTUVWX";
const ROW_LETTERS: &[u8] = b"ABCDEFGHJKLMNPQRSTUV"; // 20 letters (no I, O)
const COL_SETS: [&[u8]; 3] = [
    b"ABCDEFGH", // zone % 3 == 1
    b"JKLMNPQR", // zone % 3 == 2
    b"STUVWXYZ", // zone % 3 == 0
];

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MgrsPoint {
    pub lat: f64,
    pub lon: f64,
    pub mgrs: String,
    pub compact_mgrs: String,
    pub precision: u8,
    pub resolution_meters: u32,
    pub gzd: String,
    pub square100k: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ParsedTargetLine {
    pub line_number: usize,
    pub raw: String,
    pub valid: bool,
    pub error: Option<String>,
    pub mgrs: Option<String>,
    pub precision: Option<u8>,
    pub resolution_meters: Option<u32>,
    pub lat: Option<f64>,
    pub lon: Option<f64>,
    pub alt: Option<f64>,
    pub label: Option<String>,
}

#[derive(Debug, Clone, Copy)]
pub struct UtmCoord {
    pub zone: u8,
    pub band: char,
    pub easting: f64,
    pub northing: f64,
    pub is_north: bool,
}

pub fn precision_to_resolution_m(precision: u8) -> u32 {
    match precision {
        0 => 100_000,
        1 => 10_000,
        2 => 1_000,
        3 => 100,
        4 => 10,
        _ => 1,
    }
}

fn latitude_band(lat: f64) -> Result<char, GeoError> {
    if !(-80.0..=84.0).contains(&lat) {
        return Err(GeoError::LatitudeOutOfRange(lat));
    }
    if lat >= 72.0 {
        return Ok('X');
    }
    let idx = ((lat + 80.0) / 8.0).floor() as usize;
    Ok(BAND_LETTERS[idx.min(BAND_LETTERS.len() - 1)] as char)
}

fn band_lat_bounds(band: char) -> Result<(f64, f64), GeoError> {
    let idx = BAND_LETTERS
        .iter()
        .position(|&b| b as char == band)
        .ok_or_else(|| GeoError::InvalidMgrs(format!("Invalid latitude band '{band}'")))?;
    let min_lat = -80.0 + (idx as f64) * 8.0;
    let max_lat = if band == 'X' { 84.0 } else { min_lat + 8.0 };
    Ok((min_lat, max_lat))
}

fn utm_zone(lat: f64, lon: f64) -> u8 {
    let mut lon_norm = ((lon + 180.0) % 360.0 + 360.0) % 360.0 - 180.0;
    if lon >= 180.0 {
        lon_norm = 179.999999;
    }
    let mut zone = ((lon_norm + 180.0) / 6.0).floor() as u8 + 1;
    if zone > 60 {
        zone = 60;
    }
    // Norway exception (32V)
    if (56.0..64.0).contains(&lat) && (3.0..12.0).contains(&lon_norm) {
        zone = 32;
    }
    // Svalbard exceptions (31X, 33X, 35X, 37X)
    if (72.0..=84.0).contains(&lat) {
        if (0.0..9.0).contains(&lon_norm) {
            zone = 31;
        } else if (9.0..21.0).contains(&lon_norm) {
            zone = 33;
        } else if (21.0..33.0).contains(&lon_norm) {
            zone = 35;
        } else if (33.0..42.0).contains(&lon_norm) {
            zone = 37;
        }
    }
    zone
}

fn meridional_arc(phi: f64) -> f64 {
    let e2 = WGS84_E2;
    let e4 = e2 * e2;
    let e6 = e4 * e2;
    WGS84_A
        * ((1.0 - e2 / 4.0 - 3.0 * e4 / 64.0 - 5.0 * e6 / 256.0) * phi
            - (3.0 * e2 / 8.0 + 3.0 * e4 / 32.0 + 45.0 * e6 / 1024.0) * (2.0 * phi).sin()
            + (15.0 * e4 / 256.0 + 45.0 * e6 / 1024.0) * (4.0 * phi).sin()
            - (35.0 * e6 / 3072.0) * (6.0 * phi).sin())
}

pub fn latlon_to_utm(lat: f64, lon: f64) -> Result<UtmCoord, GeoError> {
    if !(-80.0..=84.0).contains(&lat) {
        return Err(GeoError::LatitudeOutOfRange(lat));
    }
    if !(-180.0..=180.0).contains(&lon) {
        return Err(GeoError::LongitudeOutOfRange(lon));
    }
    let zone = utm_zone(lat, lon);
    let band = latitude_band(lat)?;
    let lon0_deg = (zone as f64 - 1.0) * 6.0 - 180.0 + 3.0;
    let lon_norm = if lon == 180.0 { -180.0 } else { lon };

    let phi = lat.to_radians();
    let lam = lon_norm.to_radians();
    let lam0 = lon0_deg.to_radians();

    let sin_phi = phi.sin();
    let cos_phi = phi.cos();
    let tan_phi = phi.tan();

    let nu = WGS84_A / (1.0 - WGS84_E2 * sin_phi * sin_phi).sqrt();
    let t = tan_phi * tan_phi;
    let c = WGS84_EP2 * cos_phi * cos_phi;
    let a_val = cos_phi * (lam - lam0);
    let a2 = a_val * a_val;
    let a3 = a2 * a_val;
    let a4 = a3 * a_val;
    let a5 = a4 * a_val;
    let a6 = a5 * a_val;

    let m = meridional_arc(phi);

    let easting = UTM_K0
        * nu
        * (a_val
            + (1.0 - t + c) * a3 / 6.0
            + (5.0 - 18.0 * t + t * t + 72.0 * c - 58.0 * WGS84_EP2) * a5 / 120.0)
        + 500_000.0;

    let mut northing = UTM_K0
        * (m
            + nu * tan_phi
                * (a2 / 2.0
                    + (5.0 - t + 9.0 * c + 4.0 * c * c) * a4 / 24.0
                    + (61.0 - 58.0 * t + t * t + 600.0 * c - 330.0 * WGS84_EP2) * a6 / 720.0));

    let is_north = lat >= 0.0;
    if !is_north {
        northing += 10_000_000.0;
    }

    Ok(UtmCoord {
        zone,
        band,
        easting,
        northing,
        is_north,
    })
}

pub fn utm_to_latlon(zone: u8, is_north: bool, easting: f64, northing: f64) -> (f64, f64) {
    let x = easting - 500_000.0;
    let y = if is_north {
        northing
    } else {
        northing - 10_000_000.0
    };

    let m = y / UTM_K0;
    let mu = m
        / (WGS84_A
            * (1.0
                - WGS84_E2 / 4.0
                - 3.0 * WGS84_E2.powi(2) / 64.0
                - 5.0 * WGS84_E2.powi(3) / 256.0));

    let e1 = (1.0 - (1.0 - WGS84_E2).sqrt()) / (1.0 + (1.0 - WGS84_E2).sqrt());
    let e1_2 = e1 * e1;
    let e1_3 = e1_2 * e1;
    let e1_4 = e1_3 * e1;

    let phi1 = mu
        + (3.0 * e1 / 2.0 - 27.0 * e1_3 / 32.0) * (2.0 * mu).sin()
        + (21.0 * e1_2 / 16.0 - 55.0 * e1_4 / 32.0) * (4.0 * mu).sin()
        + (151.0 * e1_3 / 96.0) * (6.0 * mu).sin()
        + (1097.0 * e1_4 / 512.0) * (8.0 * mu).sin();

    let sin_p1 = phi1.sin();
    let cos_p1 = phi1.cos();
    let tan_p1 = phi1.tan();

    let nu1 = WGS84_A / (1.0 - WGS84_E2 * sin_p1 * sin_p1).sqrt();
    let rho1 = WGS84_A * (1.0 - WGS84_E2) / (1.0 - WGS84_E2 * sin_p1 * sin_p1).powf(1.5);
    let t1 = tan_p1 * tan_p1;
    let c1 = WGS84_EP2 * cos_p1 * cos_p1;
    let d = x / (nu1 * UTM_K0);
    let d2 = d * d;
    let d3 = d2 * d;
    let d4 = d3 * d;
    let d5 = d4 * d;
    let d6 = d5 * d;

    let lat_rad = phi1
        - (nu1 * tan_p1 / rho1)
            * (d2 / 2.0
                - (5.0 + 3.0 * t1 + 10.0 * c1 - 4.0 * c1 * c1 - 9.0 * WGS84_EP2) * d4 / 24.0
                + (61.0 + 90.0 * t1 + 298.0 * c1 + 45.0 * t1 * t1
                    - 252.0 * WGS84_EP2
                    - 3.0 * c1 * c1)
                    * d6
                    / 720.0);

    let lon0_rad = ((zone as f64 - 1.0) * 6.0 - 180.0 + 3.0).to_radians();
    let lon_rad = lon0_rad
        + (d - (1.0 + 2.0 * t1 + c1) * d3 / 6.0
            + (5.0 - 2.0 * c1 + 28.0 * t1 - 3.0 * c1 * c1 + 8.0 * WGS84_EP2 + 24.0 * t1 * t1)
                * d5
                / 120.0)
            / cos_p1;

    (lat_rad.to_degrees(), lon_rad.to_degrees())
}

fn col_row_letters(zone: u8, e100k: usize, n100k: usize) -> Result<(char, char), GeoError> {
    if !(1..=8).contains(&e100k) {
        return Err(GeoError::InvalidMgrs(format!(
            "100km easting index {e100k} out of range"
        )));
    }
    let set_idx = ((zone as usize - 1) % 6) % 3;
    let col_letter = COL_SETS[set_idx][e100k - 1] as char;

    let row_origin = if zone % 2 == 1 { 0 } else { 5 }; // 'A' or 'F'
    let row_idx = (n100k + row_origin) % ROW_LETTERS.len();
    let row_letter = ROW_LETTERS[row_idx] as char;
    Ok((col_letter, row_letter))
}

pub fn latlon_to_mgrs(lat: f64, lon: f64, precision: u8) -> Result<String, GeoError> {
    if !(1..=5).contains(&precision) {
        return Err(GeoError::InvalidPrecision(precision));
    }
    let utm = latlon_to_utm(lat, lon)?;
    let e_m = utm.easting.floor().clamp(100_000.0, 899_999.0) as u64;
    let n_m = utm.northing.floor().clamp(0.0, 9_999_999.0) as u64;

    let e100k = (e_m / 100_000) as usize;
    let n100k = (n_m / 100_000) as usize;
    let (col, row) = col_row_letters(utm.zone, e100k, n100k)?;

    let e_rem = e_m % 100_000;
    let n_rem = n_m % 100_000;
    let div = 10u64.pow((5 - precision) as u32);
    let e_dig = e_rem / div;
    let n_dig = n_rem / div;
    let width = precision as usize;

    Ok(format!(
        "{}{} {}{} {:0width$} {:0width$}",
        utm.zone,
        utm.band,
        col,
        row,
        e_dig,
        n_dig,
        width = width
    ))
}

pub fn format_compact(mgrs: &str) -> String {
    mgrs.split_whitespace().collect::<String>()
}

pub fn mgrs_to_latlon(input: &str) -> Result<MgrsPoint, GeoError> {
    let cleaned: String = input
        .trim()
        .to_uppercase()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .collect();
    if cleaned.len() < 5 {
        return Err(GeoError::InvalidMgrs(format!(
            "Too short: '{}'",
            input.trim()
        )));
    }

    let bytes = cleaned.as_bytes();
    let mut pos = 0;
    while pos < bytes.len() && bytes[pos].is_ascii_digit() {
        pos += 1;
    }
    if pos == 0 || pos > 2 {
        return Err(GeoError::InvalidMgrs("Missing or invalid UTM zone".into()));
    }
    let zone: u8 = cleaned[..pos]
        .parse()
        .map_err(|_| GeoError::InvalidMgrs("Invalid UTM zone".into()))?;
    if !(1..=60).contains(&zone) {
        return Err(GeoError::InvalidMgrs(format!("UTM zone {zone} not in 1..60")));
    }

    if pos + 3 > cleaned.len() {
        return Err(GeoError::InvalidMgrs("Missing band or 100km square letters".into()));
    }
    let band = bytes[pos] as char;
    let col = bytes[pos + 1] as char;
    let row = bytes[pos + 2] as char;
    let coords_part = &cleaned[(pos + 3)..];

    if coords_part.len() % 2 != 0 {
        return Err(GeoError::InvalidMgrs(
            "Numeric easting/northing digits must have even total length".into(),
        ));
    }
    let precision = (coords_part.len() / 2) as u8;
    if precision > 5 {
        return Err(GeoError::InvalidMgrs(
            "Precision exceeds 10 digits (1m)".into(),
        ));
    }
    if !coords_part.bytes().all(|b| b.is_ascii_digit()) {
        return Err(GeoError::InvalidMgrs(
            "Coordinate portion must contain digits only".into(),
        ));
    }

    // Resolve 100km easting column
    let set_idx = ((zone as usize - 1) % 6) % 3;
    let col_idx = COL_SETS[set_idx]
        .iter()
        .position(|&c| c as char == col)
        .ok_or_else(|| {
            GeoError::InvalidMgrs(format!("Column letter '{col}' invalid for zone {zone}"))
        })?;
    let e100k = (col_idx + 1) as f64;

    // Resolve 100km northing row
    let row_idx = ROW_LETTERS
        .iter()
        .position(|&r| r as char == row)
        .ok_or_else(|| GeoError::InvalidMgrs(format!("Invalid 100km row letter '{row}'")))?;
    let row_origin = if zone % 2 == 1 { 0 } else { 5 };
    let row_offset = (row_idx + ROW_LETTERS.len() - row_origin) % ROW_LETTERS.len();

    let (e_rem, n_rem, half_cell) = if precision == 0 {
        (0.0, 0.0, 50_000.0)
    } else {
        let half = precision as usize;
        let mult = 10f64.powi(5 - precision as i32);
        let e_val: f64 = coords_part[..half]
            .parse()
            .map_err(|_| GeoError::InvalidMgrs("Bad easting digits".into()))?;
        let n_val: f64 = coords_part[half..]
            .parse()
            .map_err(|_| GeoError::InvalidMgrs("Bad northing digits".into()))?;
        (e_val * mult, n_val * mult, 0.5 * mult)
    };

    let easting = e100k * 100_000.0 + e_rem + half_cell;
    let is_north = band >= 'N';
    let (band_min_lat, band_max_lat) = band_lat_bounds(band)?;
    let mid_lat = 0.5 * (band_min_lat + band_max_lat);
    let cm_lon = (zone as f64 - 1.0) * 6.0 - 180.0 + 3.0;

    // Approximate UTM northing of band minimum latitude at the central meridian
    let band_min_utm = latlon_to_utm(band_min_lat.max(-79.999), cm_lon)?;
    let band_max_utm = latlon_to_utm(band_max_lat.min(83.999), cm_lon)?;
    let min_n = if !is_north && band_min_utm.northing > 9_900_000.0 {
        // Near equator in southern hemisphere
        band_min_utm.northing
    } else {
        band_min_utm.northing
    };
    let max_n = if !is_north && band_max_lat == 0.0 {
        10_000_000.0
    } else {
        band_max_utm.northing + 100_000.0
    };
    let target_mid_n = 0.5 * (min_n + max_n);

    // Search 2,000,000 m cycles to find the northing whose decoded latitude matches the band best
    let base_n = (row_offset as f64) * 100_000.0 + n_rem + half_cell;
    let mut best_northing = base_n;
    let mut best_score = f64::INFINITY;
    for k in 0..=5 {
        let candidate_n = (k as f64) * 2_000_000.0 + base_n;
        let (c_lat, _) = utm_to_latlon(zone, is_north, easting, candidate_n);
        if (band_min_lat - 0.5..=band_max_lat + 0.5).contains(&c_lat) {
            let score = (c_lat - mid_lat).abs() + (candidate_n - target_mid_n).abs() * 1e-7;
            if score < best_score {
                best_score = score;
                best_northing = candidate_n;
            }
        }
    }
    if best_score.is_infinite() {
        // Fallback by closest band midpoint northing
        let k = ((target_mid_n - base_n) / 2_000_000.0).round().max(0.0);
        best_northing = k * 2_000_000.0 + base_n;
    }

    let (lat, lon) = utm_to_latlon(zone, is_north, easting, best_northing);
    if !(-80.5..=84.5).contains(&lat) {
        return Err(GeoError::InvalidMgrs("Decoded point outside valid MGRS latitude".into()));
    }

    let canonical = if precision == 0 {
        format!("{}{} {}{}", zone, band, col, row)
    } else {
        let half = precision as usize;
        format!(
            "{}{} {}{} {} {}",
            zone,
            band,
            col,
            row,
            &coords_part[..half],
            &coords_part[half..]
        )
    };

    Ok(MgrsPoint {
        lat,
        lon,
        compact_mgrs: format_compact(&canonical),
        mgrs: canonical,
        precision,
        resolution_meters: precision_to_resolution_m(precision),
        gzd: format!("{zone}{band}"),
        square100k: format!("{col}{row}"),
    })
}

/// Parses newline-separated MGRS targets.
/// Supports formats like:
///   "38S MB 44840 86420"
///   "38SMB4484086420"
///   "38S MB 44840 86420 120m TGT-01"
///   "38S MB 44840 86420, 120, Recon Point"
pub fn parse_mgrs_target_lines(text: &str) -> Vec<ParsedTargetLine> {
    let mut results = Vec::new();
    for (idx, raw_line) in text.lines().enumerate() {
        let trimmed = raw_line.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') || trimmed.starts_with("//") {
            continue;
        }
        let line_number = idx + 1;
        let parsed = parse_single_target_line(line_number, trimmed);
        results.push(parsed);
    }
    results
}

fn parse_single_target_line(line_number: usize, trimmed: &str) -> ParsedTargetLine {
    // Split on commas or whitespace, then try consuming tokens from left until we get a valid MGRS coordinate.
    let normalized = trimmed.replace(',', " ");
    let tokens: Vec<&str> = normalized.split_whitespace().collect();
    if tokens.is_empty() {
        return ParsedTargetLine {
            line_number,
            raw: trimmed.to_string(),
            valid: false,
            error: Some("Empty line".into()),
            mgrs: None,
            precision: None,
            resolution_meters: None,
            lat: None,
            lon: None,
            alt: None,
            label: None,
        };
    }

    // Try candidate prefixes of length 1..=4 tokens (e.g., "38SMB4484086420" = 1 token, "38S MB 44840 86420" = 4 tokens)
    let max_tokens = tokens.len().min(4);
    let mut matched: Option<(MgrsPoint, usize)> = None;
    for take in (1..=max_tokens).rev() {
        let candidate = tokens[..take].join(" ");
        if let Ok(pt) = mgrs_to_latlon(&candidate) {
            // Require at least 2-digit precision (10km) or full 100km square
            if pt.precision >= 1 || take <= 2 {
                matched = Some((pt, take));
                break;
            }
        }
    }

    match matched {
        Some((pt, consumed)) => {
            let mut alt: Option<f64> = None;
            let mut label_parts: Vec<&str> = Vec::new();
            for &tok in &tokens[consumed..] {
                if alt.is_none() {
                    let alt_str = tok.trim_end_matches(|c: char| c == 'm' || c == 'M');
                    if let Ok(v) = alt_str.parse::<f64>() {
                        alt = Some(v);
                        continue;
                    }
                }
                label_parts.push(tok);
            }
            let label = if label_parts.is_empty() {
                None
            } else {
                Some(label_parts.join(" "))
            };
            ParsedTargetLine {
                line_number,
                raw: trimmed.to_string(),
                valid: true,
                error: None,
                mgrs: Some(pt.mgrs),
                precision: Some(pt.precision),
                resolution_meters: Some(pt.resolution_meters),
                lat: Some(pt.lat),
                lon: Some(pt.lon),
                alt,
                label,
            }
        }
        None => ParsedTargetLine {
            line_number,
            raw: trimmed.to_string(),
            valid: false,
            error: Some("Unrecognized MGRS coordinate format".into()),
            mgrs: None,
            precision: None,
            resolution_meters: None,
            lat: None,
            lon: None,
            alt: None,
            label: None,
        },
    }
}

/// Builds adaptive GeoJSON MGRS grid lines and square labels for the visible viewport.
pub fn build_mgrs_grid_geojson(
    min_lat: f64,
    min_lon: f64,
    max_lat: f64,
    max_lon: f64,
    zoom: f64,
) -> Value {
    let min_lat = min_lat.clamp(-80.0, 84.0);
    let max_lat = max_lat.clamp(-80.0, 84.0);
    let min_lon = min_lon.clamp(-180.0, 180.0);
    let max_lon = max_lon.clamp(-180.0, 180.0);

    let mut features: Vec<Value> = Vec::new();
    if min_lat >= max_lat || min_lon >= max_lon {
        return json!({ "type": "FeatureCollection", "features": features });
    }

    // Choose UTM sub-grid spacing in meters based on zoom level
    let step_m: Option<f64> = if zoom >= 15.0 {
        Some(100.0)
    } else if zoom >= 12.0 {
        Some(1_000.0)
    } else if zoom >= 9.0 {
        Some(10_000.0)
    } else if zoom >= 6.0 {
        Some(100_000.0)
    } else {
        None
    };

    // Determine UTM zones overlapping viewport
    let start_zone = utm_zone(0.5 * (min_lat + max_lat), min_lon);
    let end_zone = utm_zone(0.5 * (min_lat + max_lat), max_lon);
    let mut zones: Vec<u8> = Vec::new();
    if start_zone <= end_zone {
        for z in start_zone..=end_zone {
            zones.push(z);
        }
    } else {
        for z in start_zone..=60 {
            zones.push(z);
        }
        for z in 1..=end_zone {
            zones.push(z);
        }
    }

    // Cap zone count for very zoomed-out views
    if zones.len() <= 4 {
        if let Some(grid_m) = step_m {
            for &zone in &zones {
                let cm_lon = (zone as f64 - 1.0) * 6.0 - 180.0 + 3.0;
                let z_min_lon = (cm_lon - 3.0).max(min_lon);
                let z_max_lon = (cm_lon + 3.0).min(max_lon);
                if z_min_lon >= z_max_lon {
                    continue;
                }

                let corners = [
                    (min_lat, z_min_lon),
                    (min_lat, z_max_lon),
                    (max_lat, z_min_lon),
                    (max_lat, z_max_lon),
                ];

                let is_north = 0.5 * (min_lat + max_lat) >= 0.0;
                let mut e_min = f64::INFINITY;
                let mut e_max = f64::NEG_INFINITY;
                let mut n_min = f64::INFINITY;
                let mut n_max = f64::NEG_INFINITY;

                for &(clat, clon) in &corners {
                    if let Ok(u) = latlon_to_utm(clat, clon) {
                        // Project into current zone
                        let _ = u;
                    }
                    let (e, n) = project_into_zone(clat, clon, zone, is_north);
                    e_min = e_min.min(e);
                    e_max = e_max.max(e);
                    n_min = n_min.min(n);
                    n_max = n_max.max(n);
                }

                let e_start = (e_min / grid_m).floor() * grid_m;
                let e_end = (e_max / grid_m).ceil() * grid_m;
                let n_start = (n_min / grid_m).floor() * grid_m;
                let n_end = (n_max / grid_m).ceil() * grid_m;

                // Safety cap to keep frame budget rock-solid
                let e_count = ((e_end - e_start) / grid_m).abs();
                let n_count = ((n_end - n_start) / grid_m).abs();
                if e_count > 60.0 || n_count > 60.0 {
                    continue;
                }

                let mut e = e_start;
                while e <= e_end {
                    let is_major = (e % 100_000.0).abs() < 1.0 || (e % (grid_m * 10.0)).abs() < 1.0;
                    let mut coords = Vec::new();
                    let segs = 8;
                    for s in 0..=segs {
                        let n = n_start + (n_end - n_start) * (s as f64 / segs as f64);
                        let (lat, lon) = utm_to_latlon(zone, is_north, e, n);
                        if lon >= z_min_lon - 0.5 && lon <= z_max_lon + 0.5 {
                            coords.push(json!([lon, lat]));
                        }
                    }
                    if coords.len() >= 2 {
                        features.push(json!({
                            "type": "Feature",
                            "geometry": { "type": "LineString", "coordinates": coords },
                            "properties": { "kind": "gridLine", "major": is_major }
                        }));
                    }
                    e += grid_m;
                }

                let mut n = n_start;
                while n <= n_end {
                    let is_major = (n % 100_000.0).abs() < 1.0 || (n % (grid_m * 10.0)).abs() < 1.0;
                    let mut coords = Vec::new();
                    let segs = 8;
                    for s in 0..=segs {
                        let e_cur = e_start + (e_end - e_start) * (s as f64 / segs as f64);
                        let (lat, lon) = utm_to_latlon(zone, is_north, e_cur, n);
                        if lon >= z_min_lon - 0.5 && lon <= z_max_lon + 0.5 {
                            coords.push(json!([lon, lat]));
                        }
                    }
                    if coords.len() >= 2 {
                        features.push(json!({
                            "type": "Feature",
                            "geometry": { "type": "LineString", "coordinates": coords },
                            "properties": { "kind": "gridLine", "major": is_major }
                        }));
                    }
                    n += grid_m;
                }

                // 100km square label near center of visible zone slice
                let center_lat = 0.5 * (min_lat + max_lat);
                let center_lon = 0.5 * (z_min_lon + z_max_lon);
                if let Ok(mgrs_center) = latlon_to_mgrs(center_lat, center_lon, 3) {
                    let parts: Vec<&str> = mgrs_center.split_whitespace().collect();
                    if parts.len() >= 2 {
                        features.push(json!({
                            "type": "Feature",
                            "geometry": { "type": "Point", "coordinates": [center_lon, center_lat] },
                            "properties": {
                                "kind": "squareLabel",
                                "label": format!("{} {}", parts[0], parts[1])
                            }
                        }));
                    }
                }
            }
        }
    }

    // Add GZD longitudinal boundaries when zoomed out enough
    if zoom >= 3.0 {
        let lon_start = ((min_lon / 6.0).floor() * 6.0).max(-180.0);
        let mut lon = lon_start;
        while lon <= max_lon {
            features.push(json!({
                "type": "Feature",
                "geometry": {
                    "type": "LineString",
                    "coordinates": [[lon, min_lat], [lon, max_lat]]
                },
                "properties": { "kind": "gzdLine", "major": true }
            }));
            lon += 6.0;
        }
        let lat_start = ((min_lat / 8.0).floor() * 8.0).max(-80.0);
        let mut lat = lat_start;
        while lat <= max_lat && lat <= 72.0 {
            features.push(json!({
                "type": "Feature",
                "geometry": {
                    "type": "LineString",
                    "coordinates": [[min_lon, lat], [max_lon, lat]]
                },
                "properties": { "kind": "gzdLine", "major": true }
            }));
            lat += 8.0;
        }
    }

    json!({
        "type": "FeatureCollection",
        "features": features
    })
}

fn project_into_zone(lat: f64, lon: f64, zone: u8, is_north: bool) -> (f64, f64) {
    let lon0_deg = (zone as f64 - 1.0) * 6.0 - 180.0 + 3.0;
    let phi = lat.to_radians();
    let lam = lon.to_radians();
    let lam0 = lon0_deg.to_radians();

    let sin_phi = phi.sin();
    let cos_phi = phi.cos();
    let tan_phi = phi.tan();
    let nu = WGS84_A / (1.0 - WGS84_E2 * sin_phi * sin_phi).sqrt();
    let t = tan_phi * tan_phi;
    let c = WGS84_EP2 * cos_phi * cos_phi;
    let a = cos_phi * (lam - lam0);
    let m = meridional_arc(phi);

    let easting = UTM_K0
        * nu
        * (a + (1.0 - t + c) * a.powi(3) / 6.0
            + (5.0 - 18.0 * t + t * t + 72.0 * c - 58.0 * WGS84_EP2) * a.powi(5) / 120.0)
        + 500_000.0;

    let mut northing = UTM_K0
        * (m + nu
            * tan_phi
            * (a.powi(2) / 2.0
                + (5.0 - t + 9.0 * c + 4.0 * c * c) * a.powi(4) / 24.0
                + (61.0 - 58.0 * t + t * t + 600.0 * c - 330.0 * WGS84_EP2) * a.powi(6) / 720.0));
    if !is_north {
        northing += 10_000_000.0;
    }
    (easting, northing)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::geo::geodesic::haversine_distance_m;

    #[test]
    fn mgrs_roundtrip_northern_hemisphere() {
        let lat = 33.615_412;
        let lon = 44.366_067;
        let mgrs = latlon_to_mgrs(lat, lon, 5).expect("encode");
        assert!(mgrs.starts_with("38S "), "got {mgrs}");
        let decoded = mgrs_to_latlon(&mgrs).expect("decode");
        let err = haversine_distance_m(lat, lon, decoded.lat, decoded.lon);
        assert!(err < 1.5, "roundtrip error too high: {err}m for {mgrs}");
    }

    #[test]
    fn mgrs_roundtrip_southern_hemisphere_and_forgiving_input() {
        let lat = -33.8688;
        let lon = 151.2093;
        let mgrs = latlon_to_mgrs(lat, lon, 5).expect("encode");
        assert!(mgrs.starts_with("56H "), "got {mgrs}");
        let compact = format_compact(&mgrs).to_lowercase();
        let decoded = mgrs_to_latlon(&compact).expect("decode compact lowercase");
        let err = haversine_distance_m(lat, lon, decoded.lat, decoded.lon);
        assert!(err < 1.5, "roundtrip error {err}m");
    }

    #[test]
    fn mgrs_norway_and_svalbard_exceptions() {
        // Bergen, Norway -> 32V
        let norway = latlon_to_mgrs(60.3913, 5.3221, 4).expect("norway");
        assert!(norway.starts_with("32V "), "expected 32V, got {norway}");
        let d_no = mgrs_to_latlon(&norway).expect("decode norway");
        assert!(haversine_distance_m(60.3913, 5.3221, d_no.lat, d_no.lon) < 12.0);

        // Longyearbyen, Svalbard -> 33X
        let svalbard = latlon_to_mgrs(78.2232, 15.6267, 4).expect("svalbard");
        assert!(svalbard.starts_with("33X "), "expected 33X, got {svalbard}");
        let d_sv = mgrs_to_latlon(&svalbard).expect("decode svalbard");
        assert!(haversine_distance_m(78.2232, 15.6267, d_sv.lat, d_sv.lon) < 12.0);
    }

    #[test]
    fn mgrs_us_reference_vector() {
        // Washington Monument WGS84 exact vector -> 18S UJ 23479 06481
        let lat = 38.889484;
        let lon = -77.035279;
        let mgrs = latlon_to_mgrs(lat, lon, 5).expect("encode");
        assert_eq!(mgrs, "18S UJ 23479 06481");
        let decoded = mgrs_to_latlon(&mgrs).expect("decode ref");
        let err = haversine_distance_m(lat, lon, decoded.lat, decoded.lon);
        assert!(err < 1.5, "err={err}m");
    }

    #[test]
    fn parse_bulk_mgrs_target_lines_handles_valid_and_invalid() {
        let input = r#"
# Target list
38S MB 44840 86420
38SMB4612087350 140m Ridge Watch
INVALID_COORD
38S MB 43900 88410, 95, Valley Cross
"#;
        let lines = parse_mgrs_target_lines(input);
        assert_eq!(lines.len(), 4);
        assert!(lines[0].valid);
        assert_eq!(lines[0].alt, None);

        assert!(lines[1].valid);
        assert_eq!(lines[1].alt, Some(140.0));
        assert_eq!(lines[1].label.as_deref(), Some("Ridge Watch"));

        assert!(!lines[2].valid);
        assert!(lines[2].error.is_some());

        assert!(lines[3].valid);
        assert_eq!(lines[3].alt, Some(95.0));
        assert_eq!(lines[3].label.as_deref(), Some("Valley Cross"));
    }
}
