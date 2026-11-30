use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::geo::geodesic::{
    destination_point, haversine_distance_m, initial_bearing_deg, polygon_area_m2,
};
use crate::geo::mgrs::{latlon_to_mgrs, ParsedTargetLine};

use super::types::{
    command_has_location, LandingZone, LegStat, MavFrame, Mission, MissionStats, VehicleType,
    Waypoint,
};
use super::wpl::DEFAULT_MISSION_PALETTE;
use super::MissionError;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum BulkTargetAction {
    Waypoint,
    SplineWaypoint,
    LoiterTime,
    LoiterTurns,
    Digicam,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum BulkMgrsMode {
    SingleRoute,
    SeparateMissions,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BulkMgrsMissionRequest {
    pub lines: Vec<ParsedTargetLine>,
    pub mode: BulkMgrsMode,
    pub lz: Option<LandingZone>,
    pub vehicle_type: VehicleType,
    pub cruise_alt: f64,
    pub cruise_frame: MavFrame,
    pub takeoff_alt: f64,
    pub target_action: BulkTargetAction,
    pub target_param1: f64,
    pub target_param3: f64,
    pub auto_insert_takeoff_land: bool,
    pub precision: u8,
    pub base_name: String,
    pub colors: Vec<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum SurveyEntryCorner {
    TopLeft,
    TopRight,
    BottomLeft,
    BottomRight,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SurveyGridRequest {
    pub polygon: Vec<(f64, f64)>,
    pub altitude_m: f64,
    pub frame: MavFrame,
    pub lane_angle_deg: f64,
    pub frontlap_pct: f64,
    pub sidelap_pct: f64,
    pub sensor_width_mm: f64,
    pub sensor_height_mm: f64,
    pub focal_length_mm: f64,
    pub image_width_px: u32,
    pub image_height_px: u32,
    pub overshoot_m: f64,
    pub crosshatch: bool,
    pub entry_corner: SurveyEntryCorner,
    pub insert_camera_triggers: bool,
    pub speed_ms: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SurveyGridResult {
    pub waypoints: Vec<Waypoint>,
    pub transects: Vec<((f64, f64), (f64, f64))>,
    pub area_m2: f64,
    pub total_distance_m: f64,
    pub estimated_photos: usize,
    pub gsd_cm_per_px: f64,
    pub lane_spacing_m: f64,
    pub trigger_distance_m: f64,
}

fn make_wp(
    seq: usize,
    command: u16,
    frame: MavFrame,
    lat: f64,
    lon: f64,
    alt: f64,
    p1: f64,
    p2: f64,
    p3: f64,
    p4: f64,
    lz_locked: bool,
    precision: u8,
) -> Waypoint {
    let mgrs = if seq == 0 || command_has_location(command) {
        latlon_to_mgrs(lat, lon, precision).unwrap_or_else(|_| "OUT OF MGRS".into())
    } else {
        "—".into()
    };
    Waypoint {
        id: Uuid::new_v4().to_string(),
        seq,
        current: if seq == 0 { 1 } else { 0 },
        frame,
        command,
        param1: p1,
        param2: p2,
        param3: p3,
        param4: p4,
        lat,
        lon,
        mgrs,
        alt,
        autocontinue: 1,
        lz_locked,
    }
}

fn takeoff_cmd_for(vehicle: VehicleType) -> u16 {
    match vehicle {
        VehicleType::Vtol => 84,
        VehicleType::Copter | VehicleType::Plane => 22,
    }
}

fn land_cmd_for(vehicle: VehicleType) -> u16 {
    match vehicle {
        VehicleType::Vtol => 85,
        VehicleType::Copter | VehicleType::Plane => 21,
    }
}

pub fn generate_missions_from_mgrs_targets(
    req: &BulkMgrsMissionRequest,
) -> Result<Vec<Mission>, MissionError> {
    let valid_targets: Vec<&ParsedTargetLine> = req
        .lines
        .iter()
        .filter(|l| l.valid && l.lat.is_some() && l.lon.is_some())
        .collect();
    if valid_targets.is_empty() {
        return Err(MissionError::BulkMgrs(
            "No valid MGRS target coordinates supplied".into(),
        ));
    }

    let palette: Vec<String> = if req.colors.is_empty() {
        DEFAULT_MISSION_PALETTE
            .iter()
            .map(|s| s.to_string())
            .collect()
    } else {
        req.colors.clone()
    };

    let mut missions = Vec::new();
    match req.mode {
        BulkMgrsMode::SingleRoute => {
            let color = palette[0].clone();
            let mission = build_mission_for_targets(
                &req.base_name,
                &color,
                &valid_targets,
                req,
            );
            missions.push(mission);
        }
        BulkMgrsMode::SeparateMissions => {
            for (idx, tgt) in valid_targets.iter().enumerate() {
                let color = palette[idx % palette.len()].clone();
                let name = tgt
                    .label
                    .as_ref()
                    .map(|l| format!("{} - {}", req.base_name, l))
                    .unwrap_or_else(|| format!("{}-{:02}", req.base_name, idx + 1));
                let slice = vec![*tgt];
                let mission = build_mission_for_targets(&name, &color, &slice, req);
                missions.push(mission);
            }
        }
    }

    Ok(missions)
}

fn build_mission_for_targets(
    name: &str,
    color: &str,
    targets: &[&ParsedTargetLine],
    req: &BulkMgrsMissionRequest,
) -> Mission {
    let mut waypoints = Vec::new();
    let lz = req.lz.as_ref();

    // Home (seq 0)
    if let Some(lz_ref) = lz {
        let home_alt = lz_ref.elevation_msl.unwrap_or(0.0);
        waypoints.push(make_wp(
            0,
            16,
            MavFrame::GlobalMsl,
            lz_ref.lat,
            lz_ref.lon,
            home_alt,
            0.0,
            0.0,
            0.0,
            0.0,
            true,
            req.precision,
        ));
    } else if let Some(first) = targets.first() {
        waypoints.push(make_wp(
            0,
            16,
            MavFrame::GlobalMsl,
            first.lat.unwrap_or(0.0),
            first.lon.unwrap_or(0.0),
            0.0,
            0.0,
            0.0,
            0.0,
            0.0,
            false,
            req.precision,
        ));
    }

    // Optional Takeoff snapped to LZ
    if req.auto_insert_takeoff_land {
        if let Some(lz_ref) = lz {
            let tk_cmd = takeoff_cmd_for(req.vehicle_type);
            let p1 = if req.vehicle_type == VehicleType::Plane {
                15.0
            } else {
                0.0
            };
            waypoints.push(make_wp(
                waypoints.len(),
                tk_cmd,
                MavFrame::GlobalRelativeAlt,
                lz_ref.lat,
                lz_ref.lon,
                req.takeoff_alt,
                p1,
                0.0,
                0.0,
                0.0,
                true,
                req.precision,
            ));
        }
    }

    // Target waypoints
    for tgt in targets {
        let lat = tgt.lat.unwrap_or(0.0);
        let lon = tgt.lon.unwrap_or(0.0);
        let alt = tgt.alt.unwrap_or(req.cruise_alt);

        match req.target_action {
            BulkTargetAction::Waypoint => {
                waypoints.push(make_wp(
                    waypoints.len(),
                    16,
                    req.cruise_frame,
                    lat,
                    lon,
                    alt,
                    0.0,
                    0.0,
                    0.0,
                    0.0,
                    false,
                    req.precision,
                ));
            }
            BulkTargetAction::SplineWaypoint => {
                waypoints.push(make_wp(
                    waypoints.len(),
                    82,
                    req.cruise_frame,
                    lat,
                    lon,
                    alt,
                    0.0,
                    0.0,
                    0.0,
                    0.0,
                    false,
                    req.precision,
                ));
            }
            BulkTargetAction::LoiterTime => {
                waypoints.push(make_wp(
                    waypoints.len(),
                    19,
                    req.cruise_frame,
                    lat,
                    lon,
                    alt,
                    req.target_param1.max(5.0),
                    0.0,
                    req.target_param3,
                    0.0,
                    false,
                    req.precision,
                ));
            }
            BulkTargetAction::LoiterTurns => {
                waypoints.push(make_wp(
                    waypoints.len(),
                    18,
                    req.cruise_frame,
                    lat,
                    lon,
                    alt,
                    req.target_param1.max(1.0),
                    0.0,
                    req.target_param3,
                    0.0,
                    false,
                    req.precision,
                ));
            }
            BulkTargetAction::Digicam => {
                waypoints.push(make_wp(
                    waypoints.len(),
                    16,
                    req.cruise_frame,
                    lat,
                    lon,
                    alt,
                    0.0,
                    0.0,
                    0.0,
                    0.0,
                    false,
                    req.precision,
                ));
                waypoints.push(make_wp(
                    waypoints.len(),
                    203,
                    req.cruise_frame,
                    0.0,
                    0.0,
                    0.0,
                    0.0,
                    0.0,
                    0.0,
                    0.0,
                    false,
                    req.precision,
                ));
            }
        }
    }

    // Optional Land snapped to LZ
    if req.auto_insert_takeoff_land {
        if let Some(lz_ref) = lz {
            let ld_cmd = land_cmd_for(req.vehicle_type);
            waypoints.push(make_wp(
                waypoints.len(),
                ld_cmd,
                MavFrame::GlobalRelativeAlt,
                lz_ref.lat,
                lz_ref.lon,
                0.0,
                0.0,
                0.0,
                0.0,
                0.0,
                true,
                req.precision,
            ));
        }
    }

    Mission {
        id: Uuid::new_v4().to_string(),
        name: name.to_string(),
        color: color.to_string(),
        visible: true,
        vehicle_type: req.vehicle_type,
        bound_lz_id: lz.map(|l| l.id.clone()),
        lz_auto_snap: lz.is_some(),
        waypoints,
        default_alt: req.cruise_alt,
        default_frame: req.cruise_frame,
        cruise_speed_ms: match req.vehicle_type {
            VehicleType::Copter => 12.0,
            VehicleType::Plane => 22.0,
            VehicleType::Vtol => 20.0,
        },
    }
}

pub fn generate_survey_grid(
    req: &SurveyGridRequest,
    precision: u8,
) -> Result<SurveyGridResult, MissionError> {
    if req.polygon.len() < 3 {
        return Err(MissionError::Survey(
            "Survey polygon requires at least 3 vertices".into(),
        ));
    }
    if req.altitude_m <= 1.0 || req.focal_length_mm <= 0.1 {
        return Err(MissionError::Survey(
            "Altitude and focal length must be positive".into(),
        ));
    }

    let lat0 = req.polygon.iter().map(|v| v.0).sum::<f64>() / req.polygon.len() as f64;
    let lon0 = req.polygon.iter().map(|v| v.1).sum::<f64>() / req.polygon.len() as f64;
    let m_per_deg_lat = 111_132.92 - 559.82 * (2.0 * lat0.to_radians()).cos();
    let m_per_deg_lon = 111_412.84 * lat0.to_radians().cos();

    let to_xy = |lat: f64, lon: f64| -> (f64, f64) {
        ((lon - lon0) * m_per_deg_lon, (lat - lat0) * m_per_deg_lat)
    };
    let to_latlon = |x: f64, y: f64| -> (f64, f64) {
        (lat0 + y / m_per_deg_lat, lon0 + x / m_per_deg_lon)
    };

    let footprint_w = (req.sensor_width_mm / req.focal_length_mm) * req.altitude_m;
    let footprint_h = (req.sensor_height_mm / req.focal_length_mm) * req.altitude_m;
    let sidelap = (req.sidelap_pct / 100.0).clamp(0.05, 0.92);
    let frontlap = (req.frontlap_pct / 100.0).clamp(0.05, 0.92);

    let lane_spacing = (footprint_w * (1.0 - sidelap)).max(2.0);
    let trigger_dist = (footprint_h * (1.0 - frontlap)).max(2.0);
    let gsd_cm = (footprint_w / (req.image_width_px.max(1) as f64)) * 100.0;

    let poly_xy: Vec<(f64, f64)> = req.polygon.iter().map(|&(la, lo)| to_xy(la, lo)).collect();

    let mut all_transects_xy: Vec<((f64, f64), (f64, f64))> = Vec::new();
    run_sweep_pass(
        &poly_xy,
        req.lane_angle_deg,
        lane_spacing,
        req.overshoot_m,
        req.entry_corner,
        &mut all_transects_xy,
    );
    if req.crosshatch {
        run_sweep_pass(
            &poly_xy,
            req.lane_angle_deg + 90.0,
            lane_spacing,
            req.overshoot_m,
            req.entry_corner,
            &mut all_transects_xy,
        );
    }

    if all_transects_xy.is_empty() {
        return Err(MissionError::Survey(
            "Polygon too small for configured lane spacing".into(),
        ));
    }

    let mut transects = Vec::with_capacity(all_transects_xy.len());
    let mut waypoints = Vec::new();
    let mut total_distance_m = 0.0;

    if req.insert_camera_triggers {
        waypoints.push(make_wp(
            0,
            206,
            req.frame,
            0.0,
            0.0,
            0.0,
            trigger_dist,
            0.0,
            1.0,
            0.0,
            false,
            precision,
        ));
    }

    let mut prev_pt: Option<(f64, f64)> = None;
    for &(a_xy, b_xy) in &all_transects_xy {
        let a_ll = to_latlon(a_xy.0, a_xy.1);
        let b_ll = to_latlon(b_xy.0, b_xy.1);
        transects.push((a_ll, b_ll));

        if let Some(p) = prev_pt {
            total_distance_m += haversine_distance_m(p.0, p.1, a_ll.0, a_ll.1);
        }
        total_distance_m += haversine_distance_m(a_ll.0, a_ll.1, b_ll.0, b_ll.1);
        prev_pt = Some(b_ll);

        waypoints.push(make_wp(
            waypoints.len(),
            16,
            req.frame,
            a_ll.0,
            a_ll.1,
            req.altitude_m,
            0.0,
            0.0,
            0.0,
            0.0,
            false,
            precision,
        ));
        waypoints.push(make_wp(
            waypoints.len(),
            16,
            req.frame,
            b_ll.0,
            b_ll.1,
            req.altitude_m,
            0.0,
            0.0,
            0.0,
            0.0,
            false,
            precision,
        ));
    }

    if req.insert_camera_triggers {
        waypoints.push(make_wp(
            waypoints.len(),
            206,
            req.frame,
            0.0,
            0.0,
            0.0,
            0.0,
            0.0,
            0.0,
            0.0,
            false,
            precision,
        ));
    }

    let area_m2 = polygon_area_m2(&req.polygon);
    let sweep_len: f64 = transects
        .iter()
        .map(|(a, b)| haversine_distance_m(a.0, a.1, b.0, b.1))
        .sum();
    let estimated_photos = ((sweep_len / trigger_dist).ceil() as usize).saturating_add(transects.len());

    Ok(SurveyGridResult {
        waypoints,
        transects,
        area_m2,
        total_distance_m,
        estimated_photos,
        gsd_cm_per_px: gsd_cm,
        lane_spacing_m: lane_spacing,
        trigger_distance_m: trigger_dist,
    })
}

fn run_sweep_pass(
    poly_xy: &[(f64, f64)],
    angle_deg: f64,
    lane_spacing: f64,
    overshoot_m: f64,
    entry_corner: SurveyEntryCorner,
    out: &mut Vec<((f64, f64), (f64, f64))>,
) {
    let rad = angle_deg.to_radians();
    let cos_a = rad.cos();
    let sin_a = rad.sin();
    let rotate = |x: f64, y: f64| -> (f64, f64) { (x * cos_a + y * sin_a, -x * sin_a + y * cos_a) };
    let unrotate =
        |u: f64, v: f64| -> (f64, f64) { (u * cos_a - v * sin_a, u * sin_a + v * cos_a) };

    let rot_poly: Vec<(f64, f64)> = poly_xy.iter().map(|&(x, y)| rotate(x, y)).collect();
    let min_v = rot_poly.iter().map(|p| p.1).fold(f64::INFINITY, f64::min);
    let max_v = rot_poly
        .iter()
        .map(|p| p.1)
        .fold(f64::NEG_INFINITY, f64::max);

    let mut scan_lines: Vec<((f64, f64), (f64, f64))> = Vec::new();
    let mut v = min_v + lane_spacing * 0.5;
    while v <= max_v {
        let mut xs: Vec<f64> = Vec::new();
        for i in 0..rot_poly.len() {
            let (x1, y1) = rot_poly[i];
            let (x2, y2) = rot_poly[(i + 1) % rot_poly.len()];
            if (y1 <= v && y2 > v) || (y2 <= v && y1 > v) {
                let t = (v - y1) / (y2 - y1);
                xs.push(x1 + t * (x2 - x1));
            }
        }
        xs.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
        for pair in xs.chunks_exact(2) {
            let u_start = pair[0] - overshoot_m;
            let u_end = pair[1] + overshoot_m;
            scan_lines.push((unrotate(u_start, v), unrotate(u_end, v)));
        }
        v += lane_spacing;
    }

    if matches!(
        entry_corner,
        SurveyEntryCorner::TopLeft | SurveyEntryCorner::TopRight
    ) {
        scan_lines.reverse();
    }

    let start_flipped = matches!(
        entry_corner,
        SurveyEntryCorner::TopRight | SurveyEntryCorner::BottomRight
    );

    for (idx, &(p1, p2)) in scan_lines.iter().enumerate() {
        let flip = (idx % 2 == 1) ^ start_flipped;
        if flip {
            out.push((p2, p1));
        } else {
            out.push((p1, p2));
        }
    }
}

pub fn generate_landing_approach(
    lz: &LandingZone,
    heading_deg: f64,
    approach_dist_m: f64,
    approach_alt_m: f64,
    vehicle: VehicleType,
    precision: u8,
) -> Vec<Waypoint> {
    let inbound_from_bearing = (heading_deg + 180.0) % 360.0;
    let (app_lat, app_lon) =
        destination_point(lz.lat, lz.lon, inbound_from_bearing, approach_dist_m.max(50.0));
    let (start_lat, start_lon) =
        destination_point(lz.lat, lz.lon, inbound_from_bearing, (approach_dist_m * 1.4).max(80.0));

    let land_cmd = land_cmd_for(vehicle);
    vec![
        make_wp(
            0,
            189, // DO_LAND_START
            MavFrame::GlobalRelativeAlt,
            start_lat,
            start_lon,
            approach_alt_m,
            0.0,
            0.0,
            0.0,
            0.0,
            false,
            precision,
        ),
        make_wp(
            1,
            16, // Approach WP
            MavFrame::GlobalRelativeAlt,
            app_lat,
            app_lon,
            approach_alt_m * 0.5,
            0.0,
            0.0,
            0.0,
            0.0,
            false,
            precision,
        ),
        make_wp(
            2,
            land_cmd,
            MavFrame::GlobalRelativeAlt,
            lz.lat,
            lz.lon,
            0.0,
            0.0,
            0.0,
            0.0,
            0.0,
            true,
            precision,
        ),
    ]
}

/// Catmull-Rom spline sampling for SPLINE_WAYPOINT legs.
pub fn sample_spline_preview(waypoints: &[Waypoint]) -> Vec<(f64, f64)> {
    let pts: Vec<(f64, f64, u16)> = waypoints
        .iter()
        .enumerate()
        .filter(|(i, w)| *i > 0 && command_has_location(w.command) && (w.lat.abs() > 1e-6 || w.lon.abs() > 1e-6))
        .map(|(_, w)| (w.lat, w.lon, w.command))
        .collect();

    if pts.len() < 2 {
        return pts.iter().map(|p| (p.0, p.1)).collect();
    }

    let mut out = Vec::new();
    for i in 0..(pts.len() - 1) {
        let p1 = pts[i];
        let p2 = pts[i + 1];
        if p1.2 == 82 || p2.2 == 82 {
            let p0 = if i == 0 { p1 } else { pts[i - 1] };
            let p3 = if i + 2 >= pts.len() { p2 } else { pts[i + 2] };
            let steps = 16;
            for s in 0..steps {
                let t = s as f64 / steps as f64;
                let t2 = t * t;
                let t3 = t2 * t;
                let lat = 0.5
                    * ((2.0 * p1.0)
                        + (-p0.0 + p2.0) * t
                        + (2.0 * p0.0 - 5.0 * p1.0 + 4.0 * p2.0 - p3.0) * t2
                        + (-p0.0 + 3.0 * p1.0 - 3.0 * p2.0 + p3.0) * t3);
                let lon = 0.5
                    * ((2.0 * p1.1)
                        + (-p0.1 + p2.1) * t
                        + (2.0 * p0.1 - 5.0 * p1.1 + 4.0 * p2.1 - p3.1) * t2
                        + (-p0.1 + 3.0 * p1.1 - 3.0 * p2.1 + p3.1) * t3);
                out.push((lat, lon));
            }
        } else {
            out.push((p1.0, p1.1));
        }
    }
    if let Some(last) = pts.last() {
        out.push((last.0, last.1));
    }
    out
}

pub fn compute_mission_stats(mission: &Mission) -> MissionStats {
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

    let mut legs = Vec::new();
    let mut total_distance_m = 0.0;
    for i in 0..loc_wps.len().saturating_sub(1) {
        let a = loc_wps[i];
        let b = loc_wps[i + 1];
        let d = haversine_distance_m(a.lat, a.lon, b.lat, b.lon);
        let brg = initial_bearing_deg(a.lat, a.lon, b.lat, b.lon);
        total_distance_m += d;
        legs.push(LegStat {
            from_seq: a.seq,
            to_seq: b.seq,
            distance_m: d,
            bearing_deg: brg,
        });
    }

    let loiter_time_s: f64 = mission
        .waypoints
        .iter()
        .filter(|w| w.command == 19)
        .map(|w| w.param1.max(0.0))
        .sum();
    let speed = mission.cruise_speed_ms.max(1.0);
    let estimated_flight_time_s = total_distance_m / speed + loiter_time_s;

    MissionStats {
        total_distance_m,
        estimated_flight_time_s,
        waypoint_count: mission.waypoints.len(),
        locational_count: loc_wps.len(),
        legs,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::geo::mgrs::parse_mgrs_target_lines;

    #[test]
    fn survey_grid_generates_transects_and_triggers() {
        let req = SurveyGridRequest {
            polygon: vec![
                (33.620, 44.360),
                (33.620, 44.366),
                (33.625, 44.366),
                (33.625, 44.360),
            ],
            altitude_m: 100.0,
            frame: MavFrame::GlobalRelativeAlt,
            lane_angle_deg: 0.0,
            frontlap_pct: 75.0,
            sidelap_pct: 65.0,
            sensor_width_mm: 23.5,
            sensor_height_mm: 15.6,
            focal_length_mm: 24.0,
            image_width_px: 6000,
            image_height_px: 4000,
            overshoot_m: 15.0,
            crosshatch: false,
            entry_corner: SurveyEntryCorner::BottomLeft,
            insert_camera_triggers: true,
            speed_ms: 15.0,
        };
        let res = generate_survey_grid(&req, 5).expect("survey");
        assert!(res.transects.len() >= 5, "transects={}", res.transects.len());
        assert_eq!(res.waypoints.first().unwrap().command, 206);
        assert_eq!(res.waypoints.last().unwrap().command, 206);
        assert!(res.area_m2 > 200_000.0);
        assert!(res.estimated_photos > 20);
    }

    #[test]
    fn bulk_mgrs_single_and_separate_missions() {
        let lines = parse_mgrs_target_lines(
            "38S MB 44840 86420 120m TGT-01\n38S MB 46120 87350 140m TGT-02\n",
        );
        let lz = LandingZone {
            id: "lz-1".into(),
            name: "LZ ALPHA".into(),
            mgrs: "38S MB 41200 83910".into(),
            lat: 33.6001,
            lon: 44.3502,
            elevation_msl: Some(218.0),
            is_default: true,
        };

        let single_req = BulkMgrsMissionRequest {
            lines: lines.clone(),
            mode: BulkMgrsMode::SingleRoute,
            lz: Some(lz.clone()),
            vehicle_type: VehicleType::Vtol,
            cruise_alt: 120.0,
            cruise_frame: MavFrame::GlobalTerrainAlt,
            takeoff_alt: 50.0,
            target_action: BulkTargetAction::LoiterTime,
            target_param1: 30.0,
            target_param3: 80.0,
            auto_insert_takeoff_land: true,
            precision: 5,
            base_name: "Sortie".into(),
            colors: vec![],
        };
        let single = generate_missions_from_mgrs_targets(&single_req).expect("single");
        assert_eq!(single.len(), 1);
        assert_eq!(single[0].waypoints.len(), 5); // HOME + VTOL_TK + 2 targets + VTOL_LAND
        assert_eq!(single[0].waypoints[1].command, 84);
        assert_eq!(single[0].waypoints[4].command, 85);

        let sep_req = BulkMgrsMissionRequest {
            mode: BulkMgrsMode::SeparateMissions,
            ..single_req
        };
        let sep = generate_missions_from_mgrs_targets(&sep_req).expect("separate");
        assert_eq!(sep.len(), 2);
        assert_ne!(sep[0].color, sep[1].color);
        assert_eq!(sep[0].waypoints.len(), 4);
        assert_eq!(sep[1].waypoints.len(), 4);
        assert!((sep[1].waypoints[2].alt - 140.0).abs() < 1e-6);
    }
}
