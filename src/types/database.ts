export type UserRole = 'citizen' | 'admin' | 'department_manager' | 'worker';

export type IssueCategory =
  | 'garbage'
  | 'pothole'
  | 'streetlight'
  | 'water_leakage'
  | 'drainage'
  | 'infrastructure'
  | 'other';

export type IssueSeverity = 'low' | 'medium' | 'high' | 'critical';

export type PriorityLevel = 'low' | 'medium' | 'high' | 'critical';

export type ComplaintStatus =
  | 'submitted'
  | 'ai_analyzed'
  | 'under_review'
  | 'assigned'
  | 'in_progress'
  | 'resolution_submitted'
  | 'verified'
  | 'resolved'
  | 'rejected'
  | 'withdrawn';

export type SupportedLanguage = 'en' | 'hi' | 'te';

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  phone?: string;
  role: UserRole;
  department_id?: string | null;
  preferred_language: SupportedLanguage;
  locality?: string;
  avatar_url?: string;
  notifications_enabled: boolean;
  nearby_alerts_enabled: boolean;
  is_demo: boolean;
  created_at: string;
  updated_at: string;
}

export interface Department {
  id: string;
  name: string;
  code: string;
  description: string;
  categories: IssueCategory[];
  manager_id?: string | null;
  manager_name?: string;
  sla_hours: number;
  contact_email: string;
  active_workers: number;
  color: string;
  created_at: string;
}

export interface Worker {
  id: string;
  profile_id: string;
  full_name: string;
  email: string;
  phone: string;
  department_id: string;
  designation: string;
  zone: string;
  status: 'available' | 'busy' | 'off_duty';
  completed_count: number;
  avg_rating: number;
  created_at: string;
}

export interface PriorityFactor {
  label: string;
  points: number;
  maxPoints: number;
  reason: string;
}

export interface Complaint {
  id: string;
  complaint_number: string;
  citizen_id: string;
  citizen_name: string;
  title: string;
  category: IssueCategory;
  description: string;
  original_language: SupportedLanguage;
  translated_description_en?: string;
  ai_summary?: string;
  latitude: number;
  longitude: number;
  address: string;
  locality: string;
  landmark?: string;
  severity: IssueSeverity;
  priority_score: number;
  priority_level: PriorityLevel;
  priority_reason: string;
  priority_factors: PriorityFactor[];
  priority_override_reason?: string | null;
  priority_overridden_by?: string | null;
  status: ComplaintStatus;
  rejection_reason?: string | null;
  department_id?: string | null;
  assigned_worker_id?: string | null;
  deadline?: string | null;
  confirmation_count: number;
  affected_estimate: number;
  ai_confidence?: number;
  ai_provider: 'gemini_edge' | 'local_fallback' | 'manual';
  image_url: string;
  internal_notes?: string[];
  is_demo: boolean;
  is_duplicate_flagged?: boolean;
  duplicate_of_id?: string | null;
  created_at: string;
  updated_at: string;
  resolved_at?: string | null;
  previous_status_before_withdraw?: ComplaintStatus | null;
}

export interface ComplaintImage {
  id: string;
  complaint_id: string;
  image_url: string;
  image_type: 'initial' | 'evidence' | 'reopen';
  uploaded_by: string;
  created_at: string;
}

export interface ComplaintStatusHistory {
  id: string;
  complaint_id: string;
  status: ComplaintStatus;
  note: string;
  changed_by: string;
  changed_by_name: string;
  changed_by_role: UserRole;
  created_at: string;
}

export interface ComplaintAssignment {
  id: string;
  complaint_id: string;
  department_id: string;
  worker_id?: string | null;
  assigned_by: string;
  deadline?: string | null;
  notes?: string;
  created_at: string;
}

export interface CommunityConfirmation {
  id: string;
  complaint_id: string;
  user_id: string;
  user_name: string;
  note?: string;
  created_at: string;
}

export interface ResolutionEvidence {
  id: string;
  complaint_id: string;
  worker_id: string;
  worker_name: string;
  before_image_url: string;
  after_image_url: string;
  worker_notes: string;
  ai_assessment_status: 'likely_improved' | 'uncertain_manual_review' | 'issue_persists' | 'unrelated_image';
  ai_confidence: number;
  ai_summary: string;
  ai_checks: {
    label: string;
    passed: boolean | 'uncertain';
    detail: string;
  }[];
  ai_provider: 'gemini_edge' | 'local_fallback';
  review_status: 'pending' | 'approved' | 'rejected';
  submitted_at: string;
}

export interface ResolutionReview {
  id: string;
  evidence_id: string;
  complaint_id: string;
  reviewer_id: string;
  reviewer_name: string;
  decision: 'approved' | 'rejected';
  comments: string;
  reviewed_at: string;
}

export interface ComplaintFeedback {
  id: string;
  complaint_id: string;
  citizen_id: string;
  rating: number;
  comment: string;
  issue_persists: boolean;
  evidence_image_url?: string;
  created_at: string;
}

export interface NotificationItem {
  id: string;
  user_id: string;
  title: string;
  message: string;
  type: 'status' | 'alert' | 'assignment' | 'community' | 'verification' | 'feedback';
  complaint_id?: string;
  read: boolean;
  created_at: string;
}

export interface AIAnalysisRecord {
  id: string;
  complaint_id?: string;
  analysis_type: 'image_detection' | 'duplicate_check' | 'priority_score' | 'summary' | 'resolution_verify';
  provider: 'gemini_edge' | 'local_fallback';
  input_summary: string;
  output_json: Record<string, unknown>;
  confidence?: number;
  created_at: string;
}

export interface AuditLog {
  id: string;
  actor_id: string;
  actor_name: string;
  actor_role: UserRole;
  action: string;
  entity_type: 'complaint' | 'department' | 'worker' | 'resolution' | 'priority' | 'auth' | 'system';
  entity_id: string;
  details: string;
  created_at: string;
}

export interface ComplaintComment {
  id: string;
  complaint_id: string;
  user_id: string;
  user_name: string;
  user_role: UserRole;
  content: string;
  is_internal: boolean;
  created_at: string;
}

export interface CivicAlert {
  id: string;
  title: string;
  message: string;
  locality: string;
  severity: IssueSeverity;
  category: IssueCategory;
  active: boolean;
  created_at: string;
}
