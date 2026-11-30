use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};

use uuid::Uuid;

use crate::geo::mgrs::latlon_to_mgrs;

use super::types::{
    command_has_location, is_land_command, is_takeoff_command, LandingZone, MavFrame, Mission,
    VehicleType, Waypoint,
};
use super::MissionError;

pub const DEFAULT_MISSION_PALETTE: &[&str] = &[
    "#5FA8B8", // Steel Cyan
    "#C4944E", // Warm Ochre
    "#B86D88", // Dusty Rose
    "#8BA85E", // Field Olive
    "#8A7FB8", // Slate Lavender
    "#BD775C", // Muted Terracotta
    "#6FBC91", // Phosphor Sage
    "#A87B5A", // Bronze Amber
];

pub fn parse_wpl(
    content: &str,
    name: &str,
    color: &str,
    precision: u8,
) -> Result<Mission, MissionError> {
    let mut lines = content
        .lines()
        .map(str::trim)
        .filter(|l| !l.is_empty() && !l.starts_with('#'));

    let header = lines.next().ok_or(MissionError::InvalidWplHeader)?;
    if !header.starts_with("QGC WPL") {
        return Err(MissionError::InvalidWplHeader);
    }

    let mut waypoints = Vec::new();
    let mut detected_vehicle = VehicleType::Copter;

    for (idx, line) in lines.enumerate() {
        let line_no = idx + 2;
        let cols: Vec<&str> = line.split_whitespace().collect();
        if cols.len() < 12 {
            return Err(MissionError::MalformedWplLine {
                line: line_no,
                reason: format!("expected 12 fields, got {}", cols.len()),
            });
        }

        let seq: usize = cols[0]
            .parse()
            .map_err(|_| MissionError::MalformedWplLine {
                line: line_no,
                reason: "invalid seq".into(),
            })?;
        let current: u8 = cols[1].parse().unwrap_or(0);
        let frame_num: u8 = cols[2].parse().unwrap_or(3);
        let command: u16 = cols[3]
            .parse()
            .map_err(|_| MissionError::MalformedWplLine {
                line: line_no,
                reason: "invalid MAV_CMD".into(),
            })?;
        let param1: f64 = cols[4].parse().unwrap_or(0.0);
        let param2: f64 = cols[5].parse().unwrap_or(0.0);
        let param3: f64 = cols[6].parse().unwrap_or(0.0);
        let param4: f64 = cols[7].parse().unwrap_or(0.0);
        let lat: f64 = cols[8].parse().unwrap_or(0.0);
        let lon: f64 = cols[9].parse().unwrap_or(0.0);
        let alt: f64 = cols[10].parse().unwrap_or(0.0);
        let autocontinue: u8 = cols[11].parse().unwrap_or(1);

        if matches!(command, 84 | 85 | 3000) {
            detected_vehicle = VehicleType::Vtol;
        } else if command == 189 && detected_vehicle == VehicleType::Copter {
            detected_vehicle = VehicleType::Plane;
        }

        let has_loc = (seq == 0 || command_has_location(command))
            && (lat.abs() > 1e-6 || lon.abs() > 1e-6);
        let mgrs = if has_loc {
            latlon_to_mgrs(lat, lon, precision).unwrap_or_else(|_| "OUT OF MGRS".to_string())
        } else {
            "—".to_string()
        };

        waypoints.push(Waypoint {
            id: Uuid::new_v4().to_string(),
            seq,
            current,
            frame: MavFrame::from_u8(frame_num),
            command,
            param1,
            param2,
            param3,
            param4,
            lat,
            lon,
            mgrs,
            alt,
            autocontinue,
            lz_locked: false,
        });
    }

    // Normalize sequential indices cleanly
    for (i, wp) in waypoints.iter_mut().enumerate() {
        wp.seq = i;
    }

    let default_alt = waypoints
        .iter()
        .skip(1)
        .find(|w| w.alt > 0.0 && w.command == 16)
        .map(|w| w.alt)
        .unwrap_or(100.0);

    Ok(Mission {
        id: Uuid::new_v4().to_string(),
        name: name.to_string(),
        color: color.to_string(),
        visible: true,
        vehicle_type: detected_vehicle,
        bound_lz_id: None,
        lz_auto_snap: false,
        waypoints,
        default_alt,
        default_frame: MavFrame::GlobalRelativeAlt,
        cruise_speed_ms: match detected_vehicle {
            VehicleType::Copter => 12.0,
            VehicleType::Plane => 22.0,
            VehicleType::Vtol => 20.0,
        },
    })
}

pub fn serialize_wpl(mission: &Mission) -> String {
    let mut out = String::from("QGC WPL 110\n");
    for (idx, wp) in mission.waypoints.iter().enumerate() {
        let current = if idx == 0 { 1 } else { 0 };
        let frame = wp.frame.as_u8();
        out.push_str(&format!(
            "{}\t{}\t{}\t{}\t{:.6}\t{:.6}\t{:.6}\t{:.6}\t{:.8}\t{:.8}\t{:.6}\t{}\n",
            idx,
            current,
            frame,
            wp.command,
            wp.param1,
            wp.param2,
            wp.param3,
            wp.param4,
            wp.lat,
            wp.lon,
            wp.alt,
            wp.autocontinue
        ));
    }
    out
}

pub fn sync_mission_to_lz(mission: &mut Mission, lz: &LandingZone, precision: u8) {
    let canonical_mgrs =
        latlon_to_mgrs(lz.lat, lz.lon, precision).unwrap_or_else(|_| lz.mgrs.clone());
    mission.bound_lz_id = Some(lz.id.clone());
    if !mission.lz_auto_snap {
        return;
    }

    for (idx, wp) in mission.waypoints.iter_mut().enumerate() {
        let is_home = idx == 0;
        let should_snap = is_home || is_takeoff_command(wp.command) || is_land_command(wp.command);
        if should_snap {
            wp.lat = lz.lat;
            wp.lon = lz.lon;
            wp.mgrs = canonical_mgrs.clone();
            wp.lz_locked = true;
            if is_home {
                if let Some(elev) = lz.elevation_msl {
                    wp.alt = elev;
                }
                wp.frame = MavFrame::GlobalMsl;
            }
        }
    }
}

pub fn import_waypoints_files(
    paths: &[String],
    precision: u8,
) -> Result<Vec<Mission>, MissionError> {
    let mut missions = Vec::with_capacity(paths.len());
    for (idx, path_str) in paths.iter().enumerate() {
        let path = Path::new(path_str);
        let content = fs::read_to_string(path)?;
        let stem = path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("Imported-Mission");
        let color = DEFAULT_MISSION_PALETTE[idx % DEFAULT_MISSION_PALETTE.len()];
        let mission = parse_wpl(&content, stem, color, precision)?;
        missions.push(mission);
    }
    Ok(missions)
}

pub fn export_mission_file(mission: &Mission, path: &str) -> Result<super::types::ExportResult, MissionError> {
    let content = serialize_wpl(mission);
    fs::write(path, content)?;
    Ok(super::types::ExportResult {
        mission_id: mission.id.clone(),
        mission_name: mission.name.clone(),
        file_path: path.to_string(),
        waypoint_count: mission.waypoints.len(),
    })
}

pub fn export_missions_bulk(
    missions: &[Mission],
    output_dir: &str,
) -> Result<Vec<super::types::ExportResult>, MissionError> {
    let dir = Path::new(output_dir);
    fs::create_dir_all(dir)?;

    let mut used_names: HashSet<String> = HashSet::new();
    let mut results = Vec::with_capacity(missions.len());

    for mission in missions {
        let base = sanitize_filename(&mission.name);
        let mut candidate = format!("{base}.waypoints");
        let mut suffix = 2usize;
        while used_names.contains(&candidate) {
            candidate = format!("{base}_{suffix}.waypoints");
            suffix += 1;
        }
        used_names.insert(candidate.clone());

        let full_path: PathBuf = dir.join(&candidate);
        let content = serialize_wpl(mission);
        fs::write(&full_path, content)?;
        results.push(super::types::ExportResult {
            mission_id: mission.id.clone(),
            mission_name: mission.name.clone(),
            file_path: full_path.to_string_lossy().into_owned(),
            waypoint_count: mission.waypoints.len(),
        });
    }
    Ok(results)
}

fn sanitize_filename(name: &str) -> String {
    let cleaned: String = name
        .trim()
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect();
    if cleaned.is_empty() {
        "mission".to_string()
    } else {
        cleaned
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn wpl_roundtrip_and_lz_snapping() {
        let sample = "\
QGC WPL 110
0\t1\t0\t16\t0\t0\t0\t0\t33.61541200\t44.36606700\t218.000000\t1
1\t0\t3\t84\t0\t0\t0\t0\t33.61541200\t44.36606700\t50.000000\t1
2\t0\t10\t16\t0\t0\t0\t0\t33.63000000\t44.38000000\t120.000000\t1
3\t0\t10\t19\t30\t0\t80\t0\t33.64000000\t44.39000000\t120.000000\t1
4\t0\t3\t85\t0\t0\t0\t0\t33.61541200\t44.36606700\t0.000000\t1
";
        let mut mission = parse_wpl(sample, "Sortie-01", "#00E5FF", 5).expect("parse wpl");
        assert_eq!(mission.vehicle_type, VehicleType::Vtol);
        assert_eq!(mission.waypoints.len(), 5);
        assert!(mission.waypoints[2].mgrs.starts_with("38S "));

        // Serialize and re-parse
        let serialized = serialize_wpl(&mission);
        let reparsed = parse_wpl(&serialized, "Sortie-01", "#00E5FF", 5).expect("reparse");
        assert_eq!(reparsed.waypoints.len(), 5);
        assert_eq!(reparsed.waypoints[3].command, 19);
        assert!((reparsed.waypoints[3].param1 - 30.0).abs() < 1e-6);
        assert!((reparsed.waypoints[2].lat - 33.63).abs() < 1e-6);

        // Snap to a moved LZ
        let lz = LandingZone {
            id: "lz-alpha".into(),
            name: "LZ ALPHA".into(),
            mgrs: "38S MB 41200 83910".into(),
            lat: 33.6001,
            lon: 44.3502,
            elevation_msl: Some(225.0),
            is_default: true,
        };
        mission.lz_auto_snap = true;
        sync_mission_to_lz(&mut mission, &lz, 5);

        assert!((mission.waypoints[0].lat - lz.lat).abs() < 1e-8);
        assert!((mission.waypoints[0].alt - 225.0).abs() < 1e-6);
        assert!(mission.waypoints[0].lz_locked);
        assert!((mission.waypoints[1].lat - lz.lat).abs() < 1e-8);
        assert!(mission.waypoints[1].lz_locked);
        assert!((mission.waypoints[4].lat - lz.lat).abs() < 1e-8);
        assert!(mission.waypoints[4].lz_locked);
        // Intermediate waypoints must remain untouched
        assert!((mission.waypoints[2].lat - 33.63).abs() < 1e-6);
        assert!(!mission.waypoints[2].lz_locked);
    }
}
