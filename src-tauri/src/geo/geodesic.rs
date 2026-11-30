use serde::{Deserialize, Serialize};

const EARTH_RADIUS_M: f64 = 6_371_000.0;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GeoMeasurement {
    pub total_distance_m: f64,
    pub segment_distances_m: Vec<f64>,
    pub bearings_deg: Vec<f64>,
    pub area_m2: Option<f64>,
}

pub fn haversine_distance_m(lat1: f64, lon1: f64, lat2: f64, lon2: f64) -> f64 {
    let phi1 = lat1.to_radians();
    let phi2 = lat2.to_radians();
    let d_phi = (lat2 - lat1).to_radians();
    let d_lam = (lon2 - lon1).to_radians();

    let a = (d_phi * 0.5).sin().powi(2) + phi1.cos() * phi2.cos() * (d_lam * 0.5).sin().powi(2);
    let c = 2.0 * a.sqrt().atan2((1.0 - a).max(0.0).sqrt());
    EARTH_RADIUS_M * c
}

pub fn initial_bearing_deg(lat1: f64, lon1: f64, lat2: f64, lon2: f64) -> f64 {
    let phi1 = lat1.to_radians();
    let phi2 = lat2.to_radians();
    let d_lam = (lon2 - lon1).to_radians();

    let y = d_lam.sin() * phi2.cos();
    let x = phi1.cos() * phi2.sin() - phi1.sin() * phi2.cos() * d_lam.cos();
    (y.atan2(x).to_degrees() + 360.0) % 360.0
}

pub fn destination_point(lat: f64, lon: f64, bearing_deg: f64, distance_m: f64) -> (f64, f64) {
    let delta = distance_m / EARTH_RADIUS_M;
    let theta = bearing_deg.to_radians();
    let phi1 = lat.to_radians();
    let lam1 = lon.to_radians();

    let sin_phi2 = phi1.sin() * delta.cos() + phi1.cos() * delta.sin() * theta.cos();
    let phi2 = sin_phi2.clamp(-1.0, 1.0).asin();
    let y = theta.sin() * delta.sin() * phi1.cos();
    let x = delta.cos() - phi1.sin() * phi2.sin();
    let lam2 = lam1 + y.atan2(x);

    let lon_deg = ((lam2.to_degrees() + 540.0) % 360.0) - 180.0;
    (phi2.to_degrees(), lon_deg)
}

/// Spherical excess / planar tangent approximation for survey polygons (accurate for UAV-scale areas).
pub fn polygon_area_m2(vertices: &[(f64, f64)]) -> f64 {
    if vertices.len() < 3 {
        return 0.0;
    }
    let lat0 = vertices.iter().map(|v| v.0).sum::<f64>() / vertices.len() as f64;
    let lon0 = vertices.iter().map(|v| v.1).sum::<f64>() / vertices.len() as f64;
    let m_per_deg_lat = 111_132.92 - 559.82 * (2.0 * lat0.to_radians()).cos()
        + 1.175 * (4.0 * lat0.to_radians()).cos();
    let m_per_deg_lon =
        111_412.84 * lat0.to_radians().cos() - 93.5 * (3.0 * lat0.to_radians()).cos();

    let pts: Vec<(f64, f64)> = vertices
        .iter()
        .map(|&(lat, lon)| ((lon - lon0) * m_per_deg_lon, (lat - lat0) * m_per_deg_lat))
        .collect();

    let mut sum = 0.0;
    for i in 0..pts.len() {
        let (x1, y1) = pts[i];
        let (x2, y2) = pts[(i + 1) % pts.len()];
        sum += x1 * y2 - x2 * y1;
    }
    (sum * 0.5).abs()
}

/// Interpolate points along a leg every `step_m`, always including start and end.
pub fn interpolate_track(
    lat1: f64,
    lon1: f64,
    lat2: f64,
    lon2: f64,
    step_m: f64,
) -> Vec<(f64, f64, f64)> {
    let total = haversine_distance_m(lat1, lon1, lat2, lon2);
    if total <= 1e-6 || step_m <= 0.0 {
        return vec![(lat1, lon1, 0.0), (lat2, lon2, total)];
    }
    let steps = (total / step_m).ceil().max(1.0) as usize;
    let mut out = Vec::with_capacity(steps + 1);
    for i in 0..=steps {
        let frac = (i as f64) / (steps as f64);
        let lat = lat1 + (lat2 - lat1) * frac;
        let lon = lon1 + (lon2 - lon1) * frac;
        out.push((lat, lon, total * frac));
    }
    out
}

pub fn measure_points(points: &[(f64, f64)], closed: bool) -> GeoMeasurement {
    if points.len() < 2 {
        return GeoMeasurement {
            total_distance_m: 0.0,
            segment_distances_m: vec![],
            bearings_deg: vec![],
            area_m2: None,
        };
    }
    let mut segment_distances_m = Vec::with_capacity(points.len());
    let mut bearings_deg = Vec::with_capacity(points.len());
    let mut total = 0.0;

    for i in 0..(points.len() - 1) {
        let (lat1, lon1) = points[i];
        let (lat2, lon2) = points[i + 1];
        let d = haversine_distance_m(lat1, lon1, lat2, lon2);
        let b = initial_bearing_deg(lat1, lon1, lat2, lon2);
        total += d;
        segment_distances_m.push(d);
        bearings_deg.push(b);
    }

    let area_m2 = if closed && points.len() >= 3 {
        let (lat1, lon1) = points[points.len() - 1];
        let (lat2, lon2) = points[0];
        let d = haversine_distance_m(lat1, lon1, lat2, lon2);
        let b = initial_bearing_deg(lat1, lon1, lat2, lon2);
        total += d;
        segment_distances_m.push(d);
        bearings_deg.push(b);
        Some(polygon_area_m2(points))
    } else {
        None
    };

    GeoMeasurement {
        total_distance_m: total,
        segment_distances_m,
        bearings_deg,
        area_m2,
    }
}
