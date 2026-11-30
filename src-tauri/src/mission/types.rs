use serde::{Deserialize, Deserializer, Serialize, Serializer};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum VehicleType {
    Copter,
    Plane,
    Vtol,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[repr(u8)]
pub enum MavFrame {
    GlobalMsl = 0,
    GlobalRelativeAlt = 3,
    GlobalTerrainAlt = 10,
}

impl MavFrame {
    pub fn from_u8(val: u8) -> Self {
        match val {
            0 | 5 => MavFrame::GlobalMsl,
            10 | 11 => MavFrame::GlobalTerrainAlt,
            _ => MavFrame::GlobalRelativeAlt,
        }
    }

    pub fn as_u8(self) -> u8 {
        self as u8
    }
}

impl Serialize for MavFrame {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_u8(self.as_u8())
    }
}

impl<'de> Deserialize<'de> for MavFrame {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let v = u8::deserialize(deserializer)?;
        Ok(MavFrame::from_u8(v))
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LandingZone {
    pub id: String,
    pub name: String,
    pub mgrs: String,
    pub lat: f64,
    pub lon: f64,
    pub elevation_msl: Option<f64>,
    pub is_default: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Waypoint {
    pub id: String,
    pub seq: usize,
    pub current: u8,
    pub frame: MavFrame,
    pub command: u16,
    pub param1: f64,
    pub param2: f64,
    pub param3: f64,
    pub param4: f64,
    pub lat: f64,
    pub lon: f64,
    pub mgrs: String,
    pub alt: f64,
    pub autocontinue: u8,
    pub lz_locked: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Mission {
    pub id: String,
    pub name: String,
    pub color: String,
    pub visible: bool,
    pub vehicle_type: VehicleType,
    pub bound_lz_id: Option<String>,
    pub lz_auto_snap: bool,
    pub waypoints: Vec<Waypoint>,
    pub default_alt: f64,
    pub default_frame: MavFrame,
    pub cruise_speed_ms: f64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum MavCommandCategory {
    Nav,
    Condition,
    Do,
    Fence,
    Rally,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MavCommandDef {
    pub id: u16,
    pub name: &'static str,
    pub short_name: &'static str,
    pub category: MavCommandCategory,
    pub description: &'static str,
    pub has_location: bool,
    pub param1_label: Option<&'static str>,
    pub param2_label: Option<&'static str>,
    pub param3_label: Option<&'static str>,
    pub param4_label: Option<&'static str>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LegStat {
    pub from_seq: usize,
    pub to_seq: usize,
    pub distance_m: f64,
    pub bearing_deg: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MissionStats {
    pub total_distance_m: f64,
    pub estimated_flight_time_s: f64,
    pub waypoint_count: usize,
    pub locational_count: usize,
    pub legs: Vec<LegStat>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportResult {
    pub mission_id: String,
    pub mission_name: String,
    pub file_path: String,
    pub waypoint_count: usize,
}

pub fn command_has_location(cmd: u16) -> bool {
    matches!(
        cmd,
        16 | 17
            | 18
            | 19
            | 21
            | 22
            | 31
            | 82
            | 84
            | 85
            | 94
            | 179
            | 189
            | 201
            | 5001
            | 5002
            | 5003
            | 5004
            | 5100
    )
}

pub fn is_takeoff_command(cmd: u16) -> bool {
    matches!(cmd, 22 | 84)
}

pub fn is_land_command(cmd: u16) -> bool {
    matches!(cmd, 21 | 85)
}

pub fn full_mav_command_catalog() -> Vec<MavCommandDef> {
    vec![
        MavCommandDef {
            id: 16,
            name: "MAV_CMD_NAV_WAYPOINT",
            short_name: "WAYPOINT",
            category: MavCommandCategory::Nav,
            description: "Navigate to waypoint",
            has_location: true,
            param1_label: Some("Delay (s)"),
            param2_label: Some("Accept Radius (m)"),
            param3_label: Some("Pass Radius (m)"),
            param4_label: Some("Yaw (deg)"),
        },
        MavCommandDef {
            id: 82,
            name: "MAV_CMD_NAV_SPLINE_WAYPOINT",
            short_name: "SPLINE_WAYPOINT",
            category: MavCommandCategory::Nav,
            description: "Navigate using smooth spline trajectory",
            has_location: true,
            param1_label: Some("Delay (s)"),
            param2_label: None,
            param3_label: None,
            param4_label: None,
        },
        MavCommandDef {
            id: 22,
            name: "MAV_CMD_NAV_TAKEOFF",
            short_name: "TAKEOFF",
            category: MavCommandCategory::Nav,
            description: "Takeoff from ground / hand launch",
            has_location: true,
            param1_label: Some("Pitch (deg)"),
            param2_label: None,
            param3_label: None,
            param4_label: Some("Yaw (deg)"),
        },
        MavCommandDef {
            id: 84,
            name: "MAV_CMD_NAV_VTOL_TAKEOFF",
            short_name: "VTOL_TAKEOFF",
            category: MavCommandCategory::Nav,
            description: "VTOL vertical takeoff then transition to fixed wing",
            has_location: true,
            param1_label: None,
            param2_label: Some("Transition Heading"),
            param3_label: None,
            param4_label: Some("Yaw (deg)"),
        },
        MavCommandDef {
            id: 21,
            name: "MAV_CMD_NAV_LAND",
            short_name: "LAND",
            category: MavCommandCategory::Nav,
            description: "Land at location",
            has_location: true,
            param1_label: Some("Abort Alt (m)"),
            param2_label: Some("Land Mode"),
            param3_label: None,
            param4_label: Some("Yaw (deg)"),
        },
        MavCommandDef {
            id: 85,
            name: "MAV_CMD_NAV_VTOL_LAND",
            short_name: "VTOL_LAND",
            category: MavCommandCategory::Nav,
            description: "Transition to hover and land vertically",
            has_location: true,
            param1_label: Some("Land Approach Alt"),
            param2_label: None,
            param3_label: Some("Approach Alt (m)"),
            param4_label: Some("Yaw (deg)"),
        },
        MavCommandDef {
            id: 20,
            name: "MAV_CMD_NAV_RETURN_TO_LAUNCH",
            short_name: "RTL",
            category: MavCommandCategory::Nav,
            description: "Return to home / rally point",
            has_location: false,
            param1_label: None,
            param2_label: None,
            param3_label: None,
            param4_label: None,
        },
        MavCommandDef {
            id: 17,
            name: "MAV_CMD_NAV_LOITER_UNLIM",
            short_name: "LOITER_UNLIM",
            category: MavCommandCategory::Nav,
            description: "Loiter indefinitely at location",
            has_location: true,
            param1_label: None,
            param2_label: None,
            param3_label: Some("Radius (m)"),
            param4_label: Some("Yaw (deg)"),
        },
        MavCommandDef {
            id: 18,
            name: "MAV_CMD_NAV_LOITER_TURNS",
            short_name: "LOITER_TURNS",
            category: MavCommandCategory::Nav,
            description: "Loiter for N turns around waypoint",
            has_location: true,
            param1_label: Some("Turns"),
            param2_label: Some("Heading Req"),
            param3_label: Some("Radius (m)"),
            param4_label: Some("Xtrack"),
        },
        MavCommandDef {
            id: 19,
            name: "MAV_CMD_NAV_LOITER_TIME",
            short_name: "LOITER_TIME",
            category: MavCommandCategory::Nav,
            description: "Loiter for specified seconds",
            has_location: true,
            param1_label: Some("Time (s)"),
            param2_label: Some("Heading Req"),
            param3_label: Some("Radius (m)"),
            param4_label: Some("Xtrack"),
        },
        MavCommandDef {
            id: 31,
            name: "MAV_CMD_NAV_LOITER_TO_ALT",
            short_name: "LOITER_TO_ALT",
            category: MavCommandCategory::Nav,
            description: "Loiter until reaching target altitude",
            has_location: true,
            param1_label: Some("Heading Req"),
            param2_label: Some("Radius (m)"),
            param3_label: None,
            param4_label: Some("Xtrack"),
        },
        MavCommandDef {
            id: 93,
            name: "MAV_CMD_NAV_DELAY",
            short_name: "DELAY",
            category: MavCommandCategory::Nav,
            description: "Delay next mission item",
            has_location: false,
            param1_label: Some("Delay (s)"),
            param2_label: Some("Hour UTC"),
            param3_label: Some("Min UTC"),
            param4_label: Some("Sec UTC"),
        },
        MavCommandDef {
            id: 94,
            name: "MAV_CMD_NAV_PAYLOAD_PLACE",
            short_name: "PAYLOAD_PLACE",
            category: MavCommandCategory::Nav,
            description: "Descend and release payload on surface detection",
            has_location: true,
            param1_label: Some("Max Descent (m)"),
            param2_label: None,
            param3_label: None,
            param4_label: None,
        },
        MavCommandDef {
            id: 189,
            name: "MAV_CMD_DO_LAND_START",
            short_name: "DO_LAND_START",
            category: MavCommandCategory::Do,
            description: "Marker for start of landing approach sequence",
            has_location: true,
            param1_label: None,
            param2_label: None,
            param3_label: None,
            param4_label: None,
        },
        MavCommandDef {
            id: 112,
            name: "MAV_CMD_CONDITION_DELAY",
            short_name: "CONDITION_DELAY",
            category: MavCommandCategory::Condition,
            description: "Delay execution of next Do command",
            has_location: false,
            param1_label: Some("Delay (s)"),
            param2_label: None,
            param3_label: None,
            param4_label: None,
        },
        MavCommandDef {
            id: 113,
            name: "MAV_CMD_CONDITION_CHANGE_ALT",
            short_name: "CONDITION_CHANGE_ALT",
            category: MavCommandCategory::Condition,
            description: "Ascend/descend at rate until target altitude",
            has_location: false,
            param1_label: Some("Descent/Climb (m/s)"),
            param2_label: None,
            param3_label: None,
            param4_label: None,
        },
        MavCommandDef {
            id: 114,
            name: "MAV_CMD_CONDITION_DISTANCE",
            short_name: "CONDITION_DISTANCE",
            category: MavCommandCategory::Condition,
            description: "Wait until distance to next WP < threshold",
            has_location: false,
            param1_label: Some("Distance (m)"),
            param2_label: None,
            param3_label: None,
            param4_label: None,
        },
        MavCommandDef {
            id: 115,
            name: "MAV_CMD_CONDITION_YAW",
            short_name: "CONDITION_YAW",
            category: MavCommandCategory::Condition,
            description: "Reach target heading angle",
            has_location: false,
            param1_label: Some("Angle (deg)"),
            param2_label: Some("Rate (deg/s)"),
            param3_label: Some("Dir (-1/1)"),
            param4_label: Some("Relative (0/1)"),
        },
        MavCommandDef {
            id: 177,
            name: "MAV_CMD_DO_JUMP",
            short_name: "DO_JUMP",
            category: MavCommandCategory::Do,
            description: "Jump to specified mission sequence number",
            has_location: false,
            param1_label: Some("Target Seq"),
            param2_label: Some("Repeat Count"),
            param3_label: None,
            param4_label: None,
        },
        MavCommandDef {
            id: 178,
            name: "MAV_CMD_DO_CHANGE_SPEED",
            short_name: "DO_CHANGE_SPEED",
            category: MavCommandCategory::Do,
            description: "Set target airspeed or groundspeed",
            has_location: false,
            param1_label: Some("Speed Type (0=Air,1=Gnd)"),
            param2_label: Some("Speed (m/s)"),
            param3_label: Some("Throttle (%)"),
            param4_label: None,
        },
        MavCommandDef {
            id: 179,
            name: "MAV_CMD_DO_SET_HOME",
            short_name: "DO_SET_HOME",
            category: MavCommandCategory::Do,
            description: "Change home location",
            has_location: true,
            param1_label: Some("Use Current (0/1)"),
            param2_label: None,
            param3_label: None,
            param4_label: None,
        },
        MavCommandDef {
            id: 181,
            name: "MAV_CMD_DO_SET_RELAY",
            short_name: "DO_SET_RELAY",
            category: MavCommandCategory::Do,
            description: "Set relay pin state",
            has_location: false,
            param1_label: Some("Relay #"),
            param2_label: Some("State (0/1)"),
            param3_label: None,
            param4_label: None,
        },
        MavCommandDef {
            id: 182,
            name: "MAV_CMD_DO_REPEAT_RELAY",
            short_name: "DO_REPEAT_RELAY",
            category: MavCommandCategory::Do,
            description: "Cycle relay repeatedly",
            has_location: false,
            param1_label: Some("Relay #"),
            param2_label: Some("Cycles"),
            param3_label: Some("Period (s)"),
            param4_label: None,
        },
        MavCommandDef {
            id: 183,
            name: "MAV_CMD_DO_SET_SERVO",
            short_name: "DO_SET_SERVO",
            category: MavCommandCategory::Do,
            description: "Set servo channel PWM",
            has_location: false,
            param1_label: Some("Servo Ch"),
            param2_label: Some("PWM (us)"),
            param3_label: None,
            param4_label: None,
        },
        MavCommandDef {
            id: 184,
            name: "MAV_CMD_DO_REPEAT_SERVO",
            short_name: "DO_REPEAT_SERVO",
            category: MavCommandCategory::Do,
            description: "Cycle servo PWM repeatedly",
            has_location: false,
            param1_label: Some("Servo Ch"),
            param2_label: Some("PWM (us)"),
            param3_label: Some("Cycles"),
            param4_label: Some("Period (s)"),
        },
        MavCommandDef {
            id: 201,
            name: "MAV_CMD_DO_SET_ROI",
            short_name: "DO_SET_ROI",
            category: MavCommandCategory::Do,
            description: "Point gimbal/nose at Region of Interest",
            has_location: true,
            param1_label: Some("ROI Mode"),
            param2_label: Some("WP Index"),
            param3_label: Some("ROI Index"),
            param4_label: None,
        },
        MavCommandDef {
            id: 202,
            name: "MAV_CMD_DO_DIGICAM_CONFIGURE",
            short_name: "DO_DIGICAM_CONFIG",
            category: MavCommandCategory::Do,
            description: "Configure camera parameters",
            has_location: false,
            param1_label: Some("Mode"),
            param2_label: Some("Shutter"),
            param3_label: Some("Aperture"),
            param4_label: Some("ISO"),
        },
        MavCommandDef {
            id: 203,
            name: "MAV_CMD_DO_DIGICAM_CONTROL",
            short_name: "DO_DIGICAM_CONTROL",
            category: MavCommandCategory::Do,
            description: "Trigger single camera shutter capture",
            has_location: false,
            param1_label: Some("Session"),
            param2_label: Some("Zoom Pos"),
            param3_label: Some("Zoom Step"),
            param4_label: Some("Focus Lock"),
        },
        MavCommandDef {
            id: 205,
            name: "MAV_CMD_DO_MOUNT_CONTROL",
            short_name: "DO_MOUNT_CONTROL",
            category: MavCommandCategory::Do,
            description: "Control gimbal pitch/roll/yaw",
            has_location: false,
            param1_label: Some("Pitch (deg)"),
            param2_label: Some("Roll (deg)"),
            param3_label: Some("Yaw (deg)"),
            param4_label: Some("Mount Mode"),
        },
        MavCommandDef {
            id: 206,
            name: "MAV_CMD_DO_SET_CAM_TRIGG_DIST",
            short_name: "DO_SET_CAM_TRIGG_DIST",
            category: MavCommandCategory::Do,
            description: "Trigger camera every N meters (0 = stop)",
            has_location: false,
            param1_label: Some("Distance (m)"),
            param2_label: Some("Shutter Int (ms)"),
            param3_label: Some("Trigger Once"),
            param4_label: None,
        },
        MavCommandDef {
            id: 207,
            name: "MAV_CMD_DO_FENCE_ENABLE",
            short_name: "DO_FENCE_ENABLE",
            category: MavCommandCategory::Do,
            description: "Enable or disable geofence",
            has_location: false,
            param1_label: Some("Enable (0/1/2)"),
            param2_label: None,
            param3_label: None,
            param4_label: None,
        },
        MavCommandDef {
            id: 208,
            name: "MAV_CMD_DO_PARACHUTE",
            short_name: "DO_PARACHUTE",
            category: MavCommandCategory::Do,
            description: "Enable/disable/release parachute",
            has_location: false,
            param1_label: Some("Action (0/1/2)"),
            param2_label: None,
            param3_label: None,
            param4_label: None,
        },
        MavCommandDef {
            id: 210,
            name: "MAV_CMD_DO_INVERTED_FLIGHT",
            short_name: "DO_INVERTED_FLIGHT",
            category: MavCommandCategory::Do,
            description: "Switch inverted flight mode (Plane)",
            has_location: false,
            param1_label: Some("Inverted (0/1)"),
            param2_label: None,
            param3_label: None,
            param4_label: None,
        },
        MavCommandDef {
            id: 211,
            name: "MAV_CMD_DO_GRIPPER",
            short_name: "DO_GRIPPER",
            category: MavCommandCategory::Do,
            description: "Operate cargo gripper",
            has_location: false,
            param1_label: Some("Gripper #"),
            param2_label: Some("Action (0=Rel,1=Grab)"),
            param3_label: None,
            param4_label: None,
        },
        MavCommandDef {
            id: 212,
            name: "MAV_CMD_DO_AUTOTUNE_ENABLE",
            short_name: "DO_AUTOTUNE_ENABLE",
            category: MavCommandCategory::Do,
            description: "Enable/disable autotune",
            has_location: false,
            param1_label: Some("Enable (0/1)"),
            param2_label: None,
            param3_label: None,
            param4_label: None,
        },
        MavCommandDef {
            id: 213,
            name: "MAV_CMD_NAV_SET_YAW_SPEED",
            short_name: "SET_YAW_SPEED",
            category: MavCommandCategory::Nav,
            description: "Set target yaw angle and speed",
            has_location: false,
            param1_label: Some("Yaw (deg)"),
            param2_label: Some("Speed (m/s)"),
            param3_label: Some("Relative (0/1)"),
            param4_label: None,
        },
        MavCommandDef {
            id: 3000,
            name: "MAV_CMD_DO_VTOL_TRANSITION",
            short_name: "DO_VTOL_TRANSITION",
            category: MavCommandCategory::Do,
            description: "Transition VTOL between MC (3) and FW (4)",
            has_location: false,
            param1_label: Some("State (3=MC,4=FW)"),
            param2_label: Some("Immediate (0/1)"),
            param3_label: None,
            param4_label: None,
        },
        MavCommandDef {
            id: 5000,
            name: "MAV_CMD_NAV_FENCE_RETURN_POINT",
            short_name: "FENCE_RETURN",
            category: MavCommandCategory::Fence,
            description: "Fence breach return point",
            has_location: true,
            param1_label: None,
            param2_label: None,
            param3_label: None,
            param4_label: None,
        },
        MavCommandDef {
            id: 5001,
            name: "MAV_CMD_NAV_FENCE_POLYGON_VERTEX_INCLUSION",
            short_name: "FENCE_INCL_POLY",
            category: MavCommandCategory::Fence,
            description: "Inclusion polygon fence vertex",
            has_location: true,
            param1_label: Some("Vertex Count"),
            param2_label: None,
            param3_label: None,
            param4_label: None,
        },
        MavCommandDef {
            id: 5002,
            name: "MAV_CMD_NAV_FENCE_POLYGON_VERTEX_EXCLUSION",
            short_name: "FENCE_EXCL_POLY",
            category: MavCommandCategory::Fence,
            description: "Exclusion polygon fence vertex",
            has_location: true,
            param1_label: Some("Vertex Count"),
            param2_label: None,
            param3_label: None,
            param4_label: None,
        },
        MavCommandDef {
            id: 5003,
            name: "MAV_CMD_NAV_FENCE_CIRCLE_INCLUSION",
            short_name: "FENCE_INCL_CIRCLE",
            category: MavCommandCategory::Fence,
            description: "Inclusion circular fence",
            has_location: true,
            param1_label: Some("Radius (m)"),
            param2_label: None,
            param3_label: None,
            param4_label: None,
        },
        MavCommandDef {
            id: 5004,
            name: "MAV_CMD_NAV_FENCE_CIRCLE_EXCLUSION",
            short_name: "FENCE_EXCL_CIRCLE",
            category: MavCommandCategory::Fence,
            description: "Exclusion circular fence",
            has_location: true,
            param1_label: Some("Radius (m)"),
            param2_label: None,
            param3_label: None,
            param4_label: None,
        },
        MavCommandDef {
            id: 5100,
            name: "MAV_CMD_NAV_RALLY_POINT",
            short_name: "RALLY_POINT",
            category: MavCommandCategory::Rally,
            description: "Alternative RTL rally point",
            has_location: true,
            param1_label: None,
            param2_label: None,
            param3_label: None,
            param4_label: None,
        },
    ]
}
