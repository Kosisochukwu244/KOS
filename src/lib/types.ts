export type RobotState =
  | 'IDLE'
  | 'DRIVING'
  | 'CHECKING'
  | 'CAPTURING'
  | 'ANALYSING'
  | 'TURNING'
  | 'MANUAL'
  | 'BLOCKED'
  | 'STOPPED'
  | 'ESTOPPED';

export type RobotLiveStatus = 'LIVE' | 'IDLE' | 'OFFLINE';

export type ScoutStatus = 'healthy' | 'diseased' | 'caution' | 'not_target';

export type ProfileStatus = 'new' | 'waiting' | 'active' | 'done' | 'removed';

export type RobotCommandType =
  | 'snap_and_classify'
  | 'deploy_autodrive'
  | 'test_drive_start'
  | 'test_drive_stop'
  | 'stop'
  | 'estop'
  | 'clear_estop';

export type RobotCommandStatus = 'pending' | 'acked' | 'done' | 'failed';

export type RobotEventLevel = 'info' | 'warn' | 'error';

export interface Farm {
  id: string;
  name: string;
  crop_type: string;
  rows_count: number;
  plants_per_row: number;
  created_at: string;
}

export interface Robot {
  id: string;
  name: string;
  farm_id: string | null;
  last_seen_at: string | null;
  state: RobotState;
  battery_pct: number | null;
  last_error: string | null;
  created_at: string;
}

export interface PlantRecommendation {
  summary: string;
  urgency: 'urgent' | 'this_week' | 'monitor';
  steps: string[];
  monitoring: string;
  disclaimer: string;
  generated_at: string;
}

export interface ScoutRecord {
  id: string;
  capture_id: string;
  farm_id: string | null;
  robot_id: string | null;
  crop_type: string;
  status: ScoutStatus;
  disease_guess: string | null;
  ripeness: string | null;
  confidence: number | null;
  note: string | null;
  image_url: string | null;
  row_number: number | null;
  plant_index: number | null;
  scout_run_id: string | null;
  seq: number | null;
  distance_m: number | null;
  command_id: string | null;
  ai_recommendation: PlantRecommendation | null;
  captured_at: string;
}

export interface Profile {
  user_id: string;
  email: string | null;
  display_name: string | null;
  status: ProfileStatus;
  queued_at: string | null;
  turn_started_at: string | null;
  turn_ends_at: string | null;
  turn_ended_at: string | null;
  created_at: string;
}

export interface DemoSettings {
  id: number;
  turn_minutes: number;
  auto_admit_next: boolean;
  allow_deploy: boolean;
  allow_test_drive: boolean;
  test_drive_max_mps: number;
  test_drive_max_rad_s: number;
  open_for_requests: boolean;
}

export interface RobotCommand {
  id: string;
  robot_id: string;
  command: RobotCommandType;
  payload: Record<string, unknown>;
  user_id: string | null;
  issued_by: string | null;
  status: RobotCommandStatus;
  stage: string | null;
  result: string | null;
  created_at: string;
  updated_at: string;
}

export interface RobotEvent {
  id: string;
  robot_id: string;
  level: RobotEventLevel;
  message: string;
  created_at: string;
}

export interface RobotDrive {
  robot_id: string;
  x: number;
  z: number;
  seq: number;
  lease_ms: number;
  user_id: string | null;
  updated_at: string;
}

export interface AiActionItem {
  priority: 'urgent' | 'this_week' | 'monitor';
  action: string;
  why: string;
  timing: string;
}

export interface AiInsightContent {
  summary: string;
  risk_level: 'low' | 'moderate' | 'high';
  findings: string[];
  actions: AiActionItem[];
  monitoring: string[];
  limitations: string[];
}

export interface AiInsight {
  id: string;
  scope: string;
  data_hash: string;
  content: AiInsightContent;
  created_at: string;
}

export interface SessionUser {
  id: string;
  email: string;
  displayName: string;
  isAdmin: boolean;
}
