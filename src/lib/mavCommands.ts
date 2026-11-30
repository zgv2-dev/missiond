import type { MavCommandDef, MavFrame } from "../types/mission";

export const MAV_COMMANDS: MavCommandDef[] = [
  { id: 16, name: "MAV_CMD_NAV_WAYPOINT", shortName: "WAYPOINT", category: "nav", description: "", hasLocation: true, param1Label: "Delay (s)", param2Label: "Accept R (m)", param3Label: "Pass R (m)", param4Label: "Yaw (deg)" },
  { id: 82, name: "MAV_CMD_NAV_SPLINE_WAYPOINT", shortName: "SPLINE_WAYPOINT", category: "nav", description: "", hasLocation: true, param1Label: "Delay (s)", param2Label: null, param3Label: null, param4Label: null },
  { id: 22, name: "MAV_CMD_NAV_TAKEOFF", shortName: "TAKEOFF", category: "nav", description: "", hasLocation: true, param1Label: "Pitch (deg)", param2Label: null, param3Label: null, param4Label: "Yaw (deg)" },
  { id: 84, name: "MAV_CMD_NAV_VTOL_TAKEOFF", shortName: "VTOL_TAKEOFF", category: "nav", description: "", hasLocation: true, param1Label: null, param2Label: "Trans Hdg", param3Label: null, param4Label: "Yaw (deg)" },
  { id: 21, name: "MAV_CMD_NAV_LAND", shortName: "LAND", category: "nav", description: "", hasLocation: true, param1Label: "Abort Alt (m)", param2Label: "Land Mode", param3Label: null, param4Label: "Yaw (deg)" },
  { id: 85, name: "MAV_CMD_NAV_VTOL_LAND", shortName: "VTOL_LAND", category: "nav", description: "", hasLocation: true, param1Label: "Approach Alt", param2Label: null, param3Label: "Approach (m)", param4Label: "Yaw (deg)" },
  { id: 20, name: "MAV_CMD_NAV_RETURN_TO_LAUNCH", shortName: "RTL", category: "nav", description: "", hasLocation: false, param1Label: null, param2Label: null, param3Label: null, param4Label: null },
  { id: 17, name: "MAV_CMD_NAV_LOITER_UNLIM", shortName: "LOITER_UNLIM", category: "nav", description: "", hasLocation: true, param1Label: null, param2Label: null, param3Label: "Radius (m)", param4Label: "Yaw (deg)" },
  { id: 18, name: "MAV_CMD_NAV_LOITER_TURNS", shortName: "LOITER_TURNS", category: "nav", description: "", hasLocation: true, param1Label: "Turns", param2Label: "Heading Req", param3Label: "Radius (m)", param4Label: "Xtrack" },
  { id: 19, name: "MAV_CMD_NAV_LOITER_TIME", shortName: "LOITER_TIME", category: "nav", description: "", hasLocation: true, param1Label: "Time (s)", param2Label: "Heading Req", param3Label: "Radius (m)", param4Label: "Xtrack" },
  { id: 31, name: "MAV_CMD_NAV_LOITER_TO_ALT", shortName: "LOITER_TO_ALT", category: "nav", description: "", hasLocation: true, param1Label: "Heading Req", param2Label: "Radius (m)", param3Label: null, param4Label: "Xtrack" },
  { id: 93, name: "MAV_CMD_NAV_DELAY", shortName: "DELAY", category: "nav", description: "", hasLocation: false, param1Label: "Delay (s)", param2Label: "Hour UTC", param3Label: "Min UTC", param4Label: "Sec UTC" },
  { id: 94, name: "MAV_CMD_NAV_PAYLOAD_PLACE", shortName: "PAYLOAD_PLACE", category: "nav", description: "", hasLocation: true, param1Label: "Max Descent (m)", param2Label: null, param3Label: null, param4Label: null },
  { id: 189, name: "MAV_CMD_DO_LAND_START", shortName: "DO_LAND_START", category: "do", description: "", hasLocation: true, param1Label: null, param2Label: null, param3Label: null, param4Label: null },
  { id: 112, name: "MAV_CMD_CONDITION_DELAY", shortName: "CONDITION_DELAY", category: "condition", description: "", hasLocation: false, param1Label: "Delay (s)", param2Label: null, param3Label: null, param4Label: null },
  { id: 113, name: "MAV_CMD_CONDITION_CHANGE_ALT", shortName: "CONDITION_CHANGE_ALT", category: "condition", description: "", hasLocation: false, param1Label: "Rate (m/s)", param2Label: null, param3Label: null, param4Label: null },
  { id: 114, name: "MAV_CMD_CONDITION_DISTANCE", shortName: "CONDITION_DISTANCE", category: "condition", description: "", hasLocation: false, param1Label: "Distance (m)", param2Label: null, param3Label: null, param4Label: null },
  { id: 115, name: "MAV_CMD_CONDITION_YAW", shortName: "CONDITION_YAW", category: "condition", description: "", hasLocation: false, param1Label: "Angle (deg)", param2Label: "Rate (deg/s)", param3Label: "Dir (-1/1)", param4Label: "Rel (0/1)" },
  { id: 177, name: "MAV_CMD_DO_JUMP", shortName: "DO_JUMP", category: "do", description: "", hasLocation: false, param1Label: "Target Seq", param2Label: "Repeat", param3Label: null, param4Label: null },
  { id: 178, name: "MAV_CMD_DO_CHANGE_SPEED", shortName: "DO_CHANGE_SPEED", category: "do", description: "", hasLocation: false, param1Label: "Type (0=Air,1=Gnd)", param2Label: "Speed (m/s)", param3Label: "Throttle (%)", param4Label: null },
  { id: 179, name: "MAV_CMD_DO_SET_HOME", shortName: "DO_SET_HOME", category: "do", description: "", hasLocation: true, param1Label: "Use Current", param2Label: null, param3Label: null, param4Label: null },
  { id: 181, name: "MAV_CMD_DO_SET_RELAY", shortName: "DO_SET_RELAY", category: "do", description: "", hasLocation: false, param1Label: "Relay #", param2Label: "State (0/1)", param3Label: null, param4Label: null },
  { id: 182, name: "MAV_CMD_DO_REPEAT_RELAY", shortName: "DO_REPEAT_RELAY", category: "do", description: "", hasLocation: false, param1Label: "Relay #", param2Label: "Cycles", param3Label: "Period (s)", param4Label: null },
  { id: 183, name: "MAV_CMD_DO_SET_SERVO", shortName: "DO_SET_SERVO", category: "do", description: "", hasLocation: false, param1Label: "Servo Ch", param2Label: "PWM (us)", param3Label: null, param4Label: null },
  { id: 184, name: "MAV_CMD_DO_REPEAT_SERVO", shortName: "DO_REPEAT_SERVO", category: "do", description: "", hasLocation: false, param1Label: "Servo Ch", param2Label: "PWM (us)", param3Label: "Cycles", param4Label: "Period (s)" },
  { id: 201, name: "MAV_CMD_DO_SET_ROI", shortName: "DO_SET_ROI", category: "do", description: "", hasLocation: true, param1Label: "ROI Mode", param2Label: "WP Index", param3Label: "ROI Index", param4Label: null },
  { id: 202, name: "MAV_CMD_DO_DIGICAM_CONFIGURE", shortName: "DO_DIGICAM_CONFIG", category: "do", description: "", hasLocation: false, param1Label: "Mode", param2Label: "Shutter", param3Label: "Aperture", param4Label: "ISO" },
  { id: 203, name: "MAV_CMD_DO_DIGICAM_CONTROL", shortName: "DO_DIGICAM_CONTROL", category: "do", description: "", hasLocation: false, param1Label: "Session", param2Label: "Zoom Pos", param3Label: "Zoom Step", param4Label: "Focus Lock" },
  { id: 205, name: "MAV_CMD_DO_MOUNT_CONTROL", shortName: "DO_MOUNT_CONTROL", category: "do", description: "", hasLocation: false, param1Label: "Pitch (deg)", param2Label: "Roll (deg)", param3Label: "Yaw (deg)", param4Label: "Mode" },
  { id: 206, name: "MAV_CMD_DO_SET_CAM_TRIGG_DIST", shortName: "DO_SET_CAM_TRIGG_DIST", category: "do", description: "", hasLocation: false, param1Label: "Dist (m)", param2Label: "Shutter (ms)", param3Label: "Once", param4Label: null },
  { id: 207, name: "MAV_CMD_DO_FENCE_ENABLE", shortName: "DO_FENCE_ENABLE", category: "do", description: "", hasLocation: false, param1Label: "Enable (0/1/2)", param2Label: null, param3Label: null, param4Label: null },
  { id: 208, name: "MAV_CMD_DO_PARACHUTE", shortName: "DO_PARACHUTE", category: "do", description: "", hasLocation: false, param1Label: "Action (0/1/2)", param2Label: null, param3Label: null, param4Label: null },
  { id: 210, name: "MAV_CMD_DO_INVERTED_FLIGHT", shortName: "DO_INVERTED_FLIGHT", category: "do", description: "", hasLocation: false, param1Label: "Inverted (0/1)", param2Label: null, param3Label: null, param4Label: null },
  { id: 211, name: "MAV_CMD_DO_GRIPPER", shortName: "DO_GRIPPER", category: "do", description: "", hasLocation: false, param1Label: "Gripper #", param2Label: "Action (0/1)", param3Label: null, param4Label: null },
  { id: 212, name: "MAV_CMD_DO_AUTOTUNE_ENABLE", shortName: "DO_AUTOTUNE_ENABLE", category: "do", description: "", hasLocation: false, param1Label: "Enable (0/1)", param2Label: null, param3Label: null, param4Label: null },
  { id: 213, name: "MAV_CMD_NAV_SET_YAW_SPEED", shortName: "SET_YAW_SPEED", category: "nav", description: "", hasLocation: false, param1Label: "Yaw (deg)", param2Label: "Speed (m/s)", param3Label: "Rel (0/1)", param4Label: null },
  { id: 3000, name: "MAV_CMD_DO_VTOL_TRANSITION", shortName: "DO_VTOL_TRANSITION", category: "do", description: "", hasLocation: false, param1Label: "State (3=MC,4=FW)", param2Label: "Immed (0/1)", param3Label: null, param4Label: null },
  { id: 5000, name: "MAV_CMD_NAV_FENCE_RETURN_POINT", shortName: "FENCE_RETURN", category: "fence", description: "", hasLocation: true, param1Label: null, param2Label: null, param3Label: null, param4Label: null },
  { id: 5001, name: "MAV_CMD_NAV_FENCE_POLYGON_VERTEX_INCLUSION", shortName: "FENCE_INCL_POLY", category: "fence", description: "", hasLocation: true, param1Label: "Vertex Cnt", param2Label: null, param3Label: null, param4Label: null },
  { id: 5002, name: "MAV_CMD_NAV_FENCE_POLYGON_VERTEX_EXCLUSION", shortName: "FENCE_EXCL_POLY", category: "fence", description: "", hasLocation: true, param1Label: "Vertex Cnt", param2Label: null, param3Label: null, param4Label: null },
  { id: 5003, name: "MAV_CMD_NAV_FENCE_CIRCLE_INCLUSION", shortName: "FENCE_INCL_CIRCLE", category: "fence", description: "", hasLocation: true, param1Label: "Radius (m)", param2Label: null, param3Label: null, param4Label: null },
  { id: 5004, name: "MAV_CMD_NAV_FENCE_CIRCLE_EXCLUSION", shortName: "FENCE_EXCL_CIRCLE", category: "fence", description: "", hasLocation: true, param1Label: "Radius (m)", param2Label: null, param3Label: null, param4Label: null },
  { id: 5100, name: "MAV_CMD_NAV_RALLY_POINT", shortName: "RALLY_POINT", category: "rally", description: "", hasLocation: true, param1Label: null, param2Label: null, param3Label: null, param4Label: null },
];

const CMD_MAP = new Map<number, MavCommandDef>(MAV_COMMANDS.map((c) => [c.id, c]));

export function getMavCmdDef(id: number, catalog?: MavCommandDef[]): MavCommandDef | undefined {
  if (catalog && catalog.length > 0) {
    const found = catalog.find((c) => c.id === id);
    if (found) return found;
  }
  return CMD_MAP.get(id);
}

export function commandHasLocation(cmd: number): boolean {
  return (
    cmd === 16 ||
    cmd === 17 ||
    cmd === 18 ||
    cmd === 19 ||
    cmd === 21 ||
    cmd === 22 ||
    cmd === 31 ||
    cmd === 82 ||
    cmd === 84 ||
    cmd === 85 ||
    cmd === 94 ||
    cmd === 179 ||
    cmd === 189 ||
    cmd === 201 ||
    cmd === 5001 ||
    cmd === 5002 ||
    cmd === 5003 ||
    cmd === 5004 ||
    cmd === 5100
  );
}

export function isTakeoffCmd(cmd: number): boolean {
  return cmd === 22 || cmd === 84;
}

export function isLandCmd(cmd: number): boolean {
  return cmd === 21 || cmd === 85;
}

export function frameLabel(frame: MavFrame): string {
  if (frame === 0) return "MSL";
  if (frame === 10) return "TERR";
  return "REL";
}
