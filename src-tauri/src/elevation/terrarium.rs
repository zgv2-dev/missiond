use std::collections::{HashMap, HashSet};
use std::fs;
use std::io::Cursor;
use std::path::Path;
use std::sync::Arc;

use serde::{Deserialize, Serialize};

use crate::cache::sqlite::TileCache;
use crate::geo::geodesic::{haversine_distance_m, interpolate_track};
use crate::geo::mgrs::latlon_to_mgrs;
use crate::mission::types::{command_has_location, MavFrame, Mission, Waypoint};

use super::ElevError;

const TERRARIUM_ZOOM: u32 = 12;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ElevationSample {
    pub distance_m: f64,
    pub lat: f64,
    pub lon: f64,
    pub mgrs: String,
    pub terrain_msl: f64,
    pub flight_msl: f64,
    pub agl_m: f64,
    pub slope_deg: f64,
    pub warning: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WaypointElevationMarker {
    pub seq: usize,
    pub command: u16,
    pub mgrs: String,
    pub distance_m: f64,
    pub terrain_msl: f64,
    pub flight_msl: f64,
    pub agl_m: f64,
    pub warning: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ElevationProfile {
    pub samples: Vec<ElevationSample>,
    pub waypoint_markers: Vec<WaypointElevationMarker>,
    pub min_terrain_msl: f64,
    pub max_terrain_msl: f64,
    pub min_agl_m: f64,
    pub max_flight_msl: f64,
    pub total_distance_m: f64,
    pub terrain_available: bool,
    pub min_agl_warning_m: f64,
}

#[derive(Debug, Clone)]
pub struct DemTile {
    pub width: usize,
    pub height: usize,
    pub elevations: Vec<f64>,
}

impl DemTile {
    pub fn sample_bilinear(&self, px: f64, py: f64) -> f64 {
        let max_x = (self.width - 1) as f64;
        let max_y = (self.height - 1) as f64;
        let x = px.clamp(0.0, max_x);
        let y = py.clamp(0.0, max_y);

        let x0 = x.floor() as usize;
        let y0 = y.floor() as usize;
        let x1 = (x0 + 1).min(self.width - 1);
        let y1 = (y0 + 1).min(self.height - 1);
        let dx = x - x0 as f64;
        let dy = y - y0 as f64;

        let e00 = self.elevations[y0 * self.width + x0];
        let e10 = self.elevations[y0 * self.width + x1];
        let e01 = self.elevations[y1 * self.width + x0];
        let e11 = self.elevations[y1 * self.width + x1];

        let top = e00 * (1.0 - dx) + e10 * dx;
        let bot = e01 * (1.0 - dx) + e11 * dx;
        top * (1.0 - dy) + bot * dy
    }
}

pub fn decode_terrarium_rgb(r: u8, g: u8, b: u8) -> f64 {
    (r as f64) * 256.0 + (g as f64) + (b as f64) / 256.0 - 32768.0
}

pub fn decode_terrarium_png(bytes: &[u8]) -> Result<DemTile, ElevError> {
    let decoder = png::Decoder::new(Cursor::new(bytes));
    let mut reader = decoder
        .read_info()
        .map_err(|e| ElevError::Png(e.to_string()))?;
    let mut buf = vec![0; reader.output_buffer_size()];
    let info = reader
        .next_frame(&mut buf)
        .map_err(|e| ElevError::Png(e.to_string()))?;

    let width = info.width as usize;
    let height = info.height as usize;
    let bpp = match info.color_type {
        png::ColorType::Rgb => 3,
        png::ColorType::Rgba => 4,
        other => {
            return Err(ElevError::Png(format!(
                "Unsupported Terrarium PNG color type: {other:?}"
            )));
        }
    };

    let mut elevations = Vec::with_capacity(width * height);
    let data = &buf[..info.buffer_size()];
    for px in data.chunks_exact(bpp) {
        elevations.push(decode_terrarium_rgb(px[0], px[1], px[2]));
    }

    Ok(DemTile {
        width,
        height,
        elevations,
    })
}

/// Converts lat/lon to (tile_x, tile_y, pixel_x, pixel_y) at zoom `z`.
pub fn latlon_to_tile_pixel(lat: f64, lon: f64, z: u32) -> (u32, u32, f64, f64) {
    let lat_clamped = lat.clamp(-85.05112878, 85.05112878);
    let n = (1u64 << z) as f64;
    let x_float = ((lon + 180.0) / 360.0) * n;
    let lat_rad = lat_clamped.to_radians();
    let y_float = (1.0 - (lat_rad.tan() + 1.0 / lat_rad.cos()).ln() / std::f64::consts::PI)
        * 0.5
        * n;

    let max_tile = ((1u64 << z) - 1) as u32;
    let tx = (x_float.floor() as i64).clamp(0, max_tile as i64) as u32;
    let ty = (y_float.floor() as i64).clamp(0, max_tile as i64) as u32;

    let px = (x_float - tx as f64) * 256.0;
    let py = (y_float - ty as f64) * 256.0;
    (tx, ty, px, py)
}

/// Optional local SRTM `.hgt` reader (supports SRTM1 3601x3601 and SRTM3 1201x1201 big-endian i16).
pub fn load_hgt_elevation(dir: &Path, lat: f64, lon: f64) -> Option<f64> {
    let lat_floor = lat.floor() as i32;
    let lon_floor = lon.floor() as i32;
    let ns = if lat_floor >= 0 { 'N' } else { 'S' };
    let ew = if lon_floor >= 0 { 'E' } else { 'W' };
    let filename = format!("{ns}{:02}{ew}{:03}.hgt", lat_floor.abs(), lon_floor.abs());
    let path = dir.join(filename);
    let bytes = fs::read(path).ok()?;

    let samples_per_side = match bytes.len() {
        25_934_402 => 3601usize, // SRTM1
        2_884_802 => 1201usize,  // SRTM3
        _ => return None,
    };

    let fx = (lon - lon_floor as f64).clamp(0.0, 1.0) * (samples_per_side - 1) as f64;
    let fy = (1.0 - (lat - lat_floor as f64).clamp(0.0, 1.0)) * (samples_per_side - 1) as f64;

    let x0 = (fx.floor() as usize).min(samples_per_side - 1);
    let y0 = (fy.floor() as usize).min(samples_per_side - 1);
    let x1 = (x0 + 1).min(samples_per_side - 1);
    let y1 = (y0 + 1).min(samples_per_side - 1);
    let dx = fx - x0 as f64;
    let dy = fy - y0 as f64;

    let read_i16 = |x: usize, y: usize| -> Option<f64> {
        let idx = (y * samples_per_side + x) * 2;
        let val = i16::from_be_bytes([bytes[idx], bytes[idx + 1]]);
        if val == -32768 {
            None
        } else {
            Some(val as f64)
        }
    };

    let e00 = read_i16(x0, y0)?;
    let e10 = read_i16(x1, y0).unwrap_or(e00);
    let e01 = read_i16(x0, y1).unwrap_or(e00);
    let e11 = read_i16(x1, y1).unwrap_or(e00);
    let top = e00 * (1.0 - dx) + e10 * dx;
    let bot = e01 * (1.0 - dx) + e11 * dx;
    Some(top * (1.0 - dy) + bot * dy)
}

pub async fn sample_point_elevation(
    cache: &Arc<TileCache>,
    lat: f64,
    lon: f64,
) -> Option<f64> {
    if let Some(dir) = cache.get_local_hgt_dir() {
        if let Some(elev) = load_hgt_elevation(&dir, lat, lon) {
            return Some(elev);
        }
    }
    let (tx, ty, px, py) = latlon_to_tile_pixel(lat, lon, TERRARIUM_ZOOM);
    let tile_bytes = cache
        .get_or_fetch_terrarium_tile(TERRARIUM_ZOOM, tx, ty)
        .await
        .ok()?;
    let dem = decode_terrarium_png(&tile_bytes.data).ok()?;
    Some(dem.sample_bilinear(px, py))
}

pub async fn compute_elevation_profile(
    cache: &Arc<TileCache>,
    mission: &Mission,
    home_ground_msl: Option<f64>,
    min_agl_warning_m: f64,
    precision: u8,
) -> Result<ElevationProfile, ElevError> {
    let loc_wps: Vec<&Waypoint> = mission
        .waypoints
        .iter()
        .enumerate()
        .filter(|(i, w)| {
            (*i > 0 || mission.waypoints.len() == 1)
                && command_has_location(w.command)
                && (w.lat.abs() > 1e-6 || w.lon.abs() > 1e-6)
        })
        .map(|(_, w)| w)
        .collect();

    if loc_wps.is_empty() {
        return Ok(ElevationProfile {
            samples: vec![],
            waypoint_markers: vec![],
            min_terrain_msl: 0.0,
            max_terrain_msl: 0.0,
            min_agl_m: 0.0,
            max_flight_msl: 0.0,
            total_distance_m: 0.0,
            terrain_available: false,
            min_agl_warning_m,
        });
    }

    // Collect raw track points + waypoint offsets
    let mut total_dist = 0.0;
    let mut leg_lengths = Vec::with_capacity(loc_wps.len());
    for i in 0..loc_wps.len().saturating_sub(1) {
        let d = haversine_distance_m(
            loc_wps[i].lat,
            loc_wps[i].lon,
            loc_wps[i + 1].lat,
            loc_wps[i + 1].lon,
        );
        leg_lengths.push(d);
        total_dist += d;
    }

    let step_m = (total_dist / 500.0).max(30.0);

    // Precompute needed DEM tiles concurrently
    let mut needed_tiles: HashSet<(u32, u32)> = HashSet::new();
    struct RawSample {
        dist_m: f64,
        lat: f64,
        lon: f64,
        a_alt: f64,
        a_frame: MavFrame,
        b_alt: f64,
        b_frame: MavFrame,
        frac: f64,
        wp_tag: Option<(usize, u16)>,
    }
    let mut raw_samples: Vec<RawSample> = Vec::new();

    if loc_wps.len() == 1 {
        let w = loc_wps[0];
        let (tx, ty, _, _) = latlon_to_tile_pixel(w.lat, w.lon, TERRARIUM_ZOOM);
        needed_tiles.insert((tx, ty));
        raw_samples.push(RawSample {
            dist_m: 0.0,
            lat: w.lat,
            lon: w.lon,
            a_alt: w.alt,
            a_frame: w.frame,
            b_alt: w.alt,
            b_frame: w.frame,
            frac: 0.0,
            wp_tag: Some((w.seq, w.command)),
        });
    } else {
        let mut cum_dist = 0.0;
        for i in 0..(loc_wps.len() - 1) {
            let a = loc_wps[i];
            let b = loc_wps[i + 1];
            let pts = interpolate_track(a.lat, a.lon, b.lat, b.lon, step_m);
            let leg_d = leg_lengths[i].max(1e-6);

            for (p_idx, (lat, lon, d_leg)) in pts.into_iter().enumerate() {
                if i > 0 && p_idx == 0 {
                    continue;
                }
                let (tx, ty, _, _) = latlon_to_tile_pixel(lat, lon, TERRARIUM_ZOOM);
                needed_tiles.insert((tx, ty));

                let frac = (d_leg / leg_d).clamp(0.0, 1.0);
                let wp_tag = if p_idx == 0 {
                    Some((a.seq, a.command))
                } else if i + 1 == loc_wps.len() - 1 && (frac - 1.0).abs() < 1e-6 {
                    Some((b.seq, b.command))
                } else {
                    None
                };
                raw_samples.push(RawSample {
                    dist_m: cum_dist + d_leg,
                    lat,
                    lon,
                    a_alt: a.alt,
                    a_frame: a.frame,
                    b_alt: b.alt,
                    b_frame: b.frame,
                    frac,
                    wp_tag,
                });
            }
            cum_dist += leg_lengths[i];
            // Also attach exact marker for intermediate waypoint `b` if not the final end
            if i + 1 < loc_wps.len() - 1 {
                if let Some(last) = raw_samples.last_mut() {
                    last.wp_tag = Some((b.seq, b.command));
                }
            }
        }
    }

    // Also include seq 0 home tile so home ground elevation can be resolved accurately
    if let Some(home) = mission.waypoints.first() {
        if home.lat.abs() > 1e-6 || home.lon.abs() > 1e-6 {
            let (tx, ty, _, _) = latlon_to_tile_pixel(home.lat, home.lon, TERRARIUM_ZOOM);
            needed_tiles.insert((tx, ty));
        }
    }

    let hgt_dir = cache.get_local_hgt_dir();
    let mut dem_map: HashMap<(u32, u32), DemTile> = HashMap::new();
    let tile_coords: Vec<(u32, u32)> = needed_tiles.into_iter().collect();

    // Fetch tiles concurrently in batches
    let fetches = tile_coords.iter().map(|&(tx, ty)| {
        let c = Arc::clone(cache);
        async move {
            let res = c.get_or_fetch_terrarium_tile(TERRARIUM_ZOOM, tx, ty).await;
            (tx, ty, res)
        }
    });
    for (tx, ty, res) in futures_join_all(fetches).await {
        if let Ok(cached) = res {
            if let Ok(dem) = decode_terrarium_png(&cached.data) {
                dem_map.insert((tx, ty), dem);
            }
        }
    }

    let sample_terrain = |lat: f64, lon: f64| -> (f64, bool) {
        if let Some(ref dir) = hgt_dir {
            if let Some(elev) = load_hgt_elevation(dir, lat, lon) {
                return (elev, true);
            }
        }
        let (tx, ty, px, py) = latlon_to_tile_pixel(lat, lon, TERRARIUM_ZOOM);
        if let Some(dem) = dem_map.get(&(tx, ty)) {
            (dem.sample_bilinear(px, py), true)
        } else {
            (0.0, false)
        }
    };

    // Determine Home Ground MSL
    let resolved_home_msl = home_ground_msl.unwrap_or_else(|| {
        if let Some(home) = mission.waypoints.first() {
            let (terr, ok) = sample_terrain(home.lat, home.lon);
            if ok {
                terr
            } else if home.frame == MavFrame::GlobalMsl && home.alt.abs() > 1e-3 {
                home.alt
            } else {
                0.0
            }
        } else {
            0.0
        }
    });

    let resolve_flight_msl = |alt: f64, frame: MavFrame, terrain_msl: f64| -> f64 {
        match frame {
            MavFrame::GlobalMsl => alt,
            MavFrame::GlobalRelativeAlt => resolved_home_msl + alt,
            MavFrame::GlobalTerrainAlt => terrain_msl + alt,
        }
    };

    let mut samples: Vec<ElevationSample> = Vec::with_capacity(raw_samples.len());
    let mut waypoint_markers: Vec<WaypointElevationMarker> = Vec::new();
    let mut terrain_available = false;
    let mut min_terrain_msl = f64::INFINITY;
    let mut max_terrain_msl = f64::NEG_INFINITY;
    let mut min_agl_m = f64::INFINITY;
    let mut max_flight_msl = f64::NEG_INFINITY;

    for (idx, s) in raw_samples.into_iter().enumerate() {
        let (terrain_msl, ok) = sample_terrain(s.lat, s.lon);
        if ok {
            terrain_available = true;
        }
        let flight_msl = if s.a_frame == s.b_frame {
            let alt_interp = s.a_alt + (s.b_alt - s.a_alt) * s.frac;
            resolve_flight_msl(alt_interp, s.a_frame, terrain_msl)
        } else {
            let msl_a = resolve_flight_msl(s.a_alt, s.a_frame, terrain_msl);
            let msl_b = resolve_flight_msl(s.b_alt, s.b_frame, terrain_msl);
            msl_a + (msl_b - msl_a) * s.frac
        };
        let agl_m = flight_msl - terrain_msl;
        let warning = agl_m < min_agl_warning_m;

        let slope_deg = if idx > 0 {
            let prev = &samples[idx - 1];
            let dd = (s.dist_m - prev.distance_m).max(1.0);
            ((terrain_msl - prev.terrain_msl) / dd).atan().to_degrees()
        } else {
            0.0
        };

        min_terrain_msl = min_terrain_msl.min(terrain_msl);
        max_terrain_msl = max_terrain_msl.max(terrain_msl);
        min_agl_m = min_agl_m.min(agl_m);
        max_flight_msl = max_flight_msl.max(flight_msl);

        let mgrs = latlon_to_mgrs(s.lat, s.lon, precision).unwrap_or_else(|_| "OUT OF MGRS".into());

        if let Some((seq, command)) = s.wp_tag {
            waypoint_markers.push(WaypointElevationMarker {
                seq,
                command,
                mgrs: mgrs.clone(),
                distance_m: s.dist_m,
                terrain_msl,
                flight_msl,
                agl_m,
                warning,
            });
        }

        samples.push(ElevationSample {
            distance_m: s.dist_m,
            lat: s.lat,
            lon: s.lon,
            mgrs,
            terrain_msl,
            flight_msl,
            agl_m,
            slope_deg,
            warning,
        });
    }

    if samples.is_empty() {
        min_terrain_msl = 0.0;
        max_terrain_msl = 0.0;
        min_agl_m = 0.0;
        max_flight_msl = 0.0;
    }

    Ok(ElevationProfile {
        samples,
        waypoint_markers,
        min_terrain_msl,
        max_terrain_msl,
        min_agl_m,
        max_flight_msl,
        total_distance_m: total_dist,
        terrain_available,
        min_agl_warning_m,
    })
}

async fn futures_join_all<F, T>(futs: impl IntoIterator<Item = F>) -> Vec<T>
where
    F: std::future::Future<Output = T> + Send + 'static,
    T: Send + 'static,
{
    let mut handles = Vec::new();
    for f in futs {
        handles.push(tokio::spawn(f));
    }
    let mut out = Vec::with_capacity(handles.len());
    for h in handles {
        if let Ok(v) = h.await {
            out.push(v);
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::mission::types::VehicleType;

    fn make_synthetic_terrarium_png(elev_m: f64) -> Vec<u8> {
        // Inverse of (r * 256 + g + b / 256 - 32768)
        let val = (elev_m + 32768.0).clamp(0.0, 65535.996);
        let r = (val / 256.0).floor() as u8;
        let rem = val - (r as f64) * 256.0;
        let g = rem.floor() as u8;
        let b = ((rem - g as f64) * 256.0).round().clamp(0.0, 255.0) as u8;

        let mut raw = Vec::with_capacity(256 * 256 * 3);
        for _ in 0..(256 * 256) {
            raw.push(r);
            raw.push(g);
            raw.push(b);
        }

        let mut out = Vec::new();
        {
            let mut enc = png::Encoder::new(&mut out, 256, 256);
            enc.set_color(png::ColorType::Rgb);
            enc.set_depth(png::BitDepth::Eight);
            let mut writer = enc.write_header().unwrap();
            writer.write_image_data(&raw).unwrap();
        }
        out
    }

    #[test]
    fn terrarium_rgb_decode_and_png_bilinear() {
        let elev = decode_terrarium_rgb(128, 200, 128);
        assert!((elev - 200.5).abs() < 0.01, "got {elev}");

        let png_bytes = make_synthetic_terrarium_png(425.25);
        let tile = decode_terrarium_png(&png_bytes).expect("decode png");
        assert_eq!(tile.width, 256);
        assert_eq!(tile.height, 256);
        let sampled = tile.sample_bilinear(123.4, 88.7);
        assert!((sampled - 425.25).abs() < 0.05, "sampled={sampled}");
    }

    #[tokio::test]
    async fn elevation_profile_resolves_frames_and_agl_warnings() {
        let cache = TileCache::new_in_memory().expect("cache");
        let lat = 33.6154;
        let lon = 44.3660;
        let (tx, ty, _, _) = latlon_to_tile_pixel(lat, lon, TERRARIUM_ZOOM);
        let png_bytes = make_synthetic_terrarium_png(250.0);
        cache
            .put_cached("terrarium", TERRARIUM_ZOOM, tx, ty, png_bytes, "image/png")
            .unwrap();

        let mission = Mission {
            id: "m1".into(),
            name: "Test".into(),
            color: "#00FF88".into(),
            visible: true,
            vehicle_type: VehicleType::Vtol,
            bound_lz_id: None,
            lz_auto_snap: false,
            default_alt: 100.0,
            default_frame: MavFrame::GlobalRelativeAlt,
            cruise_speed_ms: 20.0,
            waypoints: vec![
                Waypoint {
                    id: "0".into(),
                    seq: 0,
                    current: 1,
                    frame: MavFrame::GlobalMsl,
                    command: 16,
                    param1: 0.0,
                    param2: 0.0,
                    param3: 0.0,
                    param4: 0.0,
                    lat,
                    lon,
                    mgrs: "38S MB 41200 83910".into(),
                    alt: 250.0,
                    autocontinue: 1,
                    lz_locked: true,
                },
                Waypoint {
                    id: "1".into(),
                    seq: 1,
                    current: 0,
                    frame: MavFrame::GlobalRelativeAlt,
                    command: 84,
                    param1: 0.0,
                    param2: 0.0,
                    param3: 0.0,
                    param4: 0.0,
                    lat,
                    lon,
                    mgrs: "38S MB 41200 83910".into(),
                    alt: 15.0, // Below 30m AGL threshold -> triggers warning
                    autocontinue: 1,
                    lz_locked: true,
                },
                Waypoint {
                    id: "2".into(),
                    seq: 2,
                    current: 0,
                    frame: MavFrame::GlobalTerrainAlt,
                    command: 16,
                    param1: 0.0,
                    param2: 0.0,
                    param3: 0.0,
                    param4: 0.0,
                    lat: lat + 0.005,
                    lon: lon + 0.005,
                    mgrs: "38S MB 41700 84460".into(),
                    alt: 100.0,
                    autocontinue: 1,
                    lz_locked: false,
                },
            ],
        };

        // Ensure second point's tile also populated if different
        let (tx2, ty2, _, _) = latlon_to_tile_pixel(lat + 0.005, lon + 0.005, TERRARIUM_ZOOM);
        if (tx2, ty2) != (tx, ty) {
            cache
                .put_cached(
                    "terrarium",
                    TERRARIUM_ZOOM,
                    tx2,
                    ty2,
                    make_synthetic_terrarium_png(250.0),
                    "image/png",
                )
                .unwrap();
        }

        let profile = compute_elevation_profile(&cache, &mission, Some(250.0), 30.0, 5)
            .await
            .expect("profile");
        assert!(profile.terrain_available);
        assert!(!profile.samples.is_empty());
        assert_eq!(profile.waypoint_markers.len(), 2);
        // First flight WP is at 15m AGL -> warning = true
        assert!(profile.waypoint_markers[0].warning);
        assert!((profile.waypoint_markers[0].agl_m - 15.0).abs() < 0.5);
        // Second flight WP is 100m TERR -> warning = false
        assert!(!profile.waypoint_markers[1].warning);
        assert!((profile.waypoint_markers[1].agl_m - 100.0).abs() < 0.5);
    }
}
