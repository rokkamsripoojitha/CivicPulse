import type {
  Complaint,
  ComplaintStatus,
  IssueCategory,
  IssueSeverity,
  Profile,
  ResolutionEvidence,
  SupportedLanguage,
  Worker,
} from '@/types/database';
import type { CivicPulseDB } from '@/services/seedData';

export interface RegisterCitizenInput {
  fullName: string;
  email: string;
  password: string;
  phone?: string;
  locality?: string;
  preferredLanguage?: SupportedLanguage;
}

export type ProfileUpdatePatch = Partial<
  Pick<
    Profile,
    | 'full_name'
    | 'phone'
    | 'locality'
    | 'preferred_language'
    | 'notifications_enabled'
    | 'nearby_alerts_enabled'
  >
>;

export interface CreateComplaintInput {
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
  ai_confidence?: number;
  ai_provider: 'gemini_edge' | 'local_fallback' | 'manual';
  image_url: string;
  affected_estimate?: number;
}

export interface AuthRepository {
  getSessionProfile(): Promise<Profile | null>;
  signIn(email: string, password: string): Promise<Profile>;
  registerCitizen(input: RegisterCitizenInput): Promise<Profile>;
  signOut(): Promise<void>;
  requestPasswordReset(email: string): Promise<void>;
  updateProfile(actor: Profile, patch: ProfileUpdatePatch): Promise<Profile>;
  onAuthChange?(cb: (profile: Profile | null) => void): () => void;
}

export interface DataSnapshot extends Omit<CivicPulseDB, 'users' | 'nextComplaintSequence'> {}

export type SubmittedEvidenceSummary = Pick<
  ResolutionEvidence,
  'id' | 'ai_assessment_status' | 'ai_confidence' | 'ai_provider'
>;

export interface DataRepository {
  fetchSnapshot(actor: Profile): Promise<DataSnapshot>;
  createComplaint(actor: Profile, input: CreateComplaintInput): Promise<Complaint>;
  withdrawComplaint(actor: Profile, complaintId: string): Promise<void>;
  restoreComplaint(actor: Profile, complaintId: string): Promise<void>;
  editComplaint(
    actor: Profile,
    complaintId: string,
    patch: { title?: string; description?: string; category?: IssueCategory }
  ): Promise<void>;
  toggleConfirmation(actor: Profile, complaintId: string, note?: string): Promise<{ confirmed: boolean; count: number }>;
  assignComplaint(
    actor: Profile,
    complaintId: string,
    payload: { departmentId: string; workerId?: string | null; deadline?: string; notes?: string }
  ): Promise<void>;
  bulkAssignComplaints(
    actor: Profile,
    complaintIds: string[],
    payload: { departmentId: string; notes?: string }
  ): Promise<{ updated: number }>;
  updateStatus(actor: Profile, complaintId: string, status: ComplaintStatus, note: string): Promise<void>;
  overridePriority(actor: Profile, complaintId: string, newScore: number, reason: string): Promise<void>;
  escalateComplaint(actor: Profile, complaintId: string, reason: string): Promise<void>;
  submitEvidence(
    actor: Profile,
    complaintId: string,
    afterImageUrl: string,
    workerNotes: string
  ): Promise<SubmittedEvidenceSummary>;
  reviewEvidence(
    actor: Profile,
    evidenceId: string,
    decision: 'approved' | 'rejected',
    comments: string
  ): Promise<void>;
  submitFeedback(
    actor: Profile,
    complaintId: string,
    payload: { rating: number; comment: string; issuePersists: boolean; evidenceImageUrl?: string }
  ): Promise<void>;
  addComment(actor: Profile, complaintId: string, content: string, isInternal?: boolean): Promise<void>;
  markNotificationRead(userId: string, notificationId?: string): Promise<void>;
  addWorker(
    actor: Profile,
    payload: Omit<Worker, 'id' | 'profile_id' | 'completed_count' | 'avg_rating' | 'created_at'> & {
      profile_id?: string;
    }
  ): Promise<void>;
  updateWorkerStatus(actor: Profile, workerId: string, status: Worker['status']): Promise<void>;
  dismissDuplicateFlag(actor: Profile, complaintId: string): Promise<void>;
  subscribeRealtime?(actor: Profile, onChange: () => void): () => void;
}
