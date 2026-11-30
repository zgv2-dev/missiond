pub mod cache;
pub mod elevation;
pub mod geo;
pub mod mission;

use std::sync::Arc;

use serde_json::Value;
use tauri::{http, Manager, State};

use cache::sqlite::{CacheStats, TileCache};
use elevation::terrarium::{
    compute_elevation_profile as calc_elevation_profile, sample_point_elevation, ElevationProfile,
};
use geo::geodesic::{measure_points, GeoMeasurement};
use geo::mgrs::{
    build_mgrs_grid_geojson, latlon_to_mgrs as geo_latlon_to_mgrs,
    mgrs_to_latlon as geo_mgrs_to_latlon, parse_mgrs_target_lines, MgrsPoint, ParsedTargetLine,
};
use mission::autowp::{
    compute_mission_stats as calc_mission_stats,
    generate_landing_approach as build_landing_approach,
    generate_missions_from_mgrs_targets, generate_survey_grid as build_survey_grid,
    sample_spline_preview, BulkMgrsMissionRequest, SurveyGridRequest, SurveyGridResult,
};
use mission::types::{
    full_mav_command_catalog, ExportResult, LandingZone, MavCommandDef, Mission, MissionStats,
    VehicleType, Waypoint,
};
use mission::wpl::{
    export_mission_file as write_mission_file, export_missions_bulk as write_missions_bulk,
    import_waypoints_files as read_waypoints_files, parse_wpl, serialize_wpl,
    sync_mission_to_lz,
};

pub struct AppState {
    pub cache: Arc<TileCache>,
}

// ---------------- Geo / MGRS ----------------

#[tauri::command]
fn latlon_to_mgrs(lat: f64, lon: f64, precision: u8) -> Result<String, String> {
    geo_latlon_to_mgrs(lat, lon, precision).map_err(|e| e.to_string())
}

#[tauri::command]
fn mgrs_to_latlon(input: String) -> Result<MgrsPoint, String> {
    geo_mgrs_to_latlon(&input).map_err(|e| e.to_string())
}

#[tauri::command]
fn parse_mgrs_targets(text: String) -> Vec<ParsedTargetLine> {
    parse_mgrs_target_lines(&text)
}

#[tauri::command]
fn get_mgrs_grid(min_lat: f64, min_lon: f64, max_lat: f64, max_lon: f64, zoom: f64) -> Value {
    build_mgrs_grid_geojson(min_lat, min_lon, max_lat, max_lon, zoom)
}

#[tauri::command]
fn measure_geodesic(points: Vec<(f64, f64)>, closed: bool) -> GeoMeasurement {
    measure_points(&points, closed)
}

// ---------------- Mission & WPL ----------------

#[tauri::command]
fn get_mav_commands() -> Vec<MavCommandDef> {
    full_mav_command_catalog()
}

#[tauri::command]
fn import_waypoints_files(paths: Vec<String>, precision: u8) -> Result<Vec<Mission>, String> {
    read_waypoints_files(&paths, precision).map_err(|e| e.to_string())
}

#[tauri::command]
fn parse_waypoints_text(
    content: String,
    name: String,
    color: String,
    precision: u8,
) -> Result<Mission, String> {
    parse_wpl(&content, &name, &color, precision).map_err(|e| e.to_string())
}

#[tauri::command]
fn serialize_waypoints_text(mission: Mission) -> String {
    serialize_wpl(&mission)
}

#[tauri::command]
fn export_mission_file(mission: Mission, path: String) -> Result<ExportResult, String> {
    write_mission_file(&mission, &path).map_err(|e| e.to_string())
}

#[tauri::command]
fn export_missions_bulk(
    missions: Vec<Mission>,
    output_dir: String,
) -> Result<Vec<ExportResult>, String> {
    write_missions_bulk(&missions, &output_dir).map_err(|e| e.to_string())
}

#[tauri::command]
fn sync_mission_lz(mut mission: Mission, lz: LandingZone, precision: u8) -> Mission {
    sync_mission_to_lz(&mut mission, &lz, precision);
    mission
}

#[tauri::command]
fn compute_mission_stats(mission: Mission) -> MissionStats {
    calc_mission_stats(&mission)
}

// ---------------- Auto WP ----------------

#[tauri::command]
fn generate_survey_grid(
    request: SurveyGridRequest,
    precision: u8,
) -> Result<SurveyGridResult, String> {
    build_survey_grid(&request, precision).map_err(|e| e.to_string())
}

#[tauri::command]
fn generate_bulk_mgrs_missions(request: BulkMgrsMissionRequest) -> Result<Vec<Mission>, String> {
    generate_missions_from_mgrs_targets(&request).map_err(|e| e.to_string())
}

#[tauri::command]
fn generate_landing_approach(
    lz: LandingZone,
    heading_deg: f64,
    approach_dist_m: f64,
    approach_alt_m: f64,
    vehicle_type: VehicleType,
    precision: u8,
) -> Vec<Waypoint> {
    build_landing_approach(
        &lz,
        heading_deg,
        approach_dist_m,
        approach_alt_m,
        vehicle_type,
        precision,
    )
}

#[tauri::command]
fn sample_spline_path(waypoints: Vec<Waypoint>) -> Vec<(f64, f64)> {
    sample_spline_preview(&waypoints)
}

// ---------------- Elevation & Cache ----------------

#[tauri::command]
async fn sample_elevation(state: State<'_, AppState>, lat: f64, lon: f64) -> Result<Option<f64>, String> {
    Ok(sample_point_elevation(&state.cache, lat, lon).await)
}

#[tauri::command]
async fn compute_elevation_profile(
    state: State<'_, AppState>,
    mission: Mission,
    home_ground_msl: Option<f64>,
    min_agl_warning_m: f64,
    precision: u8,
) -> Result<ElevationProfile, String> {
    calc_elevation_profile(
        &state.cache,
        &mission,
        home_ground_msl,
        min_agl_warning_m,
        precision,
    )
    .await
    .map_err(|e| e.to_string())
}

#[tauri::command]
fn set_local_hgt_dir(state: State<'_, AppState>, dir: Option<String>) {
    state.cache.set_local_hgt_dir(dir);
}

#[tauri::command]
fn get_cache_stats(state: State<'_, AppState>) -> Result<CacheStats, String> {
    state.cache.stats().map_err(|e| e.to_string())
}

#[tauri::command]
fn clear_tile_cache(state: State<'_, AppState>) -> Result<(), String> {
    state.cache.clear().map_err(|e| e.to_string())
}

#[tauri::command]
async fn fetch_esri_tile(
    state: State<'_, AppState>,
    style: String,
    z: u32,
    y: u32,
    x: u32,
) -> Result<tauri::ipc::Response, String> {
    let tile = state
        .cache
        .get_or_fetch_esri_tile(&style, z, y, x)
        .await
        .map_err(|e| e.to_string())?;
    Ok(tauri::ipc::Response::new(tile.data))
}

fn parse_tile_request_uri(uri: &http::Uri) -> Option<(String, u32, u32, u32)> {
    let mut parts: Vec<&str> = Vec::new();
    if let Some(host) = uri.host() {
        if host != "localhost" && host != "127.0.0.1" && !host.ends_with(".localhost") {
            parts.push(host);
        }
    }
    for seg in uri.path().split('/').filter(|s| !s.is_empty()) {
        parts.push(seg);
    }
    // Expected: ["esri", style, z, y, x] (strip optional extension like .jpg/.png)
    if parts.len() != 5 || parts[0] != "esri" {
        return None;
    }
    let style = parts[1].to_string();
    let z: u32 = parts[2].parse().ok()?;
    let y: u32 = parts[3].parse().ok()?;
    let x_str = parts[4].split('.').next().unwrap_or(parts[4]);
    let x: u32 = x_str.parse().ok()?;
    Some((style, z, y, x))
}

fn error_response(status: u16, msg: &str) -> http::Response<Vec<u8>> {
    http::Response::builder()
        .status(status)
        .header("Access-Control-Allow-Origin", "*")
        .header("Content-Type", "text/plain")
        .body(msg.as_bytes().to_vec())
        .unwrap()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let cache = TileCache::open_default().expect("Failed to open SQLite tile cache");

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .manage(AppState {
            cache: Arc::clone(&cache),
        })
        .register_asynchronous_uri_scheme_protocol("missiond-tile", |ctx, request, responder| {
            let app = ctx.app_handle().clone();
            let uri = request.uri().clone();
            tauri::async_runtime::spawn(async move {
                let Some((style, z, y, x)) = parse_tile_request_uri(&uri) else {
                    responder.respond(error_response(400, "Invalid tile URL"));
                    return;
                };
                let state = app.state::<AppState>();
                match state.cache.get_or_fetch_esri_tile(&style, z, y, x).await {
                    Ok(tile) => {
                        let resp = http::Response::builder()
                            .status(200)
                            .header("Content-Type", tile.content_type)
                            .header("Access-Control-Allow-Origin", "*")
                            .header("Cache-Control", "public, max-age=604800")
                            .body(tile.data)
                            .unwrap();
                        responder.respond(resp);
                    }
                    Err(e) => {
                        responder.respond(error_response(502, &e.to_string()));
                    }
                }
            });
        })
        .invoke_handler(tauri::generate_handler![
            latlon_to_mgrs,
            mgrs_to_latlon,
            parse_mgrs_targets,
            get_mgrs_grid,
            measure_geodesic,
            get_mav_commands,
            import_waypoints_files,
            parse_waypoints_text,
            serialize_waypoints_text,
            export_mission_file,
            export_missions_bulk,
            sync_mission_lz,
            compute_mission_stats,
            generate_survey_grid,
            generate_bulk_mgrs_missions,
            generate_landing_approach,
            sample_spline_path,
            sample_elevation,
            compute_elevation_profile,
            set_local_hgt_dir,
            get_cache_stats,
            clear_tile_cache,
            fetch_esri_tile,
        ])
        .run(tauri::generate_context!())
        .expect("error while running MissionD Tauri application");
}
