import { generateId, sha256 } from '@/lib/utils';
import type {
  Complaint,
  ComplaintStatus,
  IssueCategory,
  IssueSeverity,
  Profile,
  SupportedLanguage,
  UserRole,
  Worker,
} from '@/types/database';
import { calculatePriority, detectDuplicates, verifyResolutionImages } from './aiEngine';
import { createSeedDatabase, type CivicPulseDB } from './seedData';

const STORAGE_KEY = 'civicpulse_db_v1';
const SESSION_KEY = 'civicpulse_session_user_id';

let memoryDb: CivicPulseDB | null = null;
const listeners = new Set<() => void>();

function notifyListeners() {
  listeners.forEach((fn) => fn());
}

export function subscribeDB(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function saveDb(db: CivicPulseDB) {
  memoryDb = db;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch (err) {
    console.warn('CivicPulse storage quota warning:', err);
  }
  notifyListeners();
}

export async function getDb(): Promise<CivicPulseDB> {
  if (memoryDb) return memoryDb;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as CivicPulseDB;
      if (parsed && parsed.version === 1 && Array.isArray(parsed.complaints)) {
        memoryDb = parsed;
        return parsed;
      }
    }
  } catch {
    // Re-seed if corrupted
  }
  const fresh = await createSeedDatabase();
  saveDb(fresh);
  return fresh;
}

export async function resetDemoDatabase(): Promise<CivicPulseDB> {
  const fresh = await createSeedDatabase();
  saveDb(fresh);
  return fresh;
}

// ==============================================================================
// AUTH & SESSION (Strictly enforces Citizen-only self-registration!)
// ==============================================================================
export function getStoredSessionUserId(): string | null {
  try {
    return localStorage.getItem(SESSION_KEY);
  } catch {
    return null;
  }
}

export function setStoredSessionUserId(userId: string | null) {
  try {
    if (userId) localStorage.setItem(SESSION_KEY, userId);
    else localStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore
  }
}

export async function authenticateUser(email: string, password: string): Promise<Profile> {
  const db = await getDb();
  const normalized = email.trim().toLowerCase();
  const found = db.users.find((u) => u.profile.email.toLowerCase() === normalized);
  if (!found) throw new Error('No account found with that email address.');
  const hash = await sha256(password);
  if (found.passwordHash !== hash) throw new Error('Incorrect password. Please try again.');
  setStoredSessionUserId(found.profile.id);
  return found.profile;
}

export async function registerCitizen(input: {
  fullName: string;
  email: string;
  password: string;
  phone?: string;
  locality?: string;
  preferredLanguage?: SupportedLanguage;
}): Promise<Profile> {
  const db = await getDb();
  const normalized = input.email.trim().toLowerCase();
  if (db.users.some((u) => u.profile.email.toLowerCase() === normalized)) {
    throw new Error('An account with this email already exists.');
  }
  if (input.password.length < 8) {
    throw new Error('Password must be at least 8 characters long.');
  }
  const now = new Date().toISOString();
  // SECURITY: Always force role='citizen' regardless of any frontend payload
  const profile: Profile = {
    id: `usr-${generateId().slice(0, 8)}`,
    email: normalized,
    full_name: input.fullName.trim(),
    phone: input.phone?.trim(),
    role: 'citizen',
    preferred_language: input.preferredLanguage || 'en',
    locality: input.locality?.trim() || 'Hyderabad',
    notifications_enabled: true,
    nearby_alerts_enabled: true,
    is_demo: false,
    created_at: now,
    updated_at: now,
  };
  const passwordHash = await sha256(input.password);
  db.users.push({ profile, passwordHash });
  db.auditLogs.unshift({
    id: `aud-${generateId().slice(0, 8)}`,
    actor_id: profile.id,
    actor_name: profile.full_name,
    actor_role: 'citizen',
    action: 'REGISTER_CITIZEN',
    entity_type: 'auth',
    entity_id: profile.id,
    details: `New citizen account registered (${profile.email}).`,
    created_at: now,
  });
  saveDb(db);
  setStoredSessionUserId(profile.id);
  return profile;
}

export async function updateUserProfile(
  actor: Profile,
  patch: Partial<Pick<Profile, 'full_name' | 'phone' | 'locality' | 'preferred_language' | 'notifications_enabled' | 'nearby_alerts_enabled'>>
): Promise<Profile> {
  const db = await getDb();
  const rec = db.users.find((u) => u.profile.id === actor.id);
  if (!rec) throw new Error('User profile not found.');
  // Never allow role escalation here
  rec.profile = {
    ...rec.profile,
    ...patch,
    role: rec.profile.role,
    updated_at: new Date().toISOString(),
  };
  saveDb(db);
  return rec.profile;
}

// Helper for RBAC assertions
function requireAuthority(actor: Profile) {
  if (actor.role !== 'admin' && actor.role !== 'department_manager') {
    throw new Error('Unauthorized: Municipal authority role required.');
  }
}

function pushAudit(
  db: CivicPulseDB,
  actor: Profile,
  action: string,
  entity_type: CivicPulseDB['auditLogs'][number]['entity_type'],
  entity_id: string,
  details: string
) {
  db.auditLogs.unshift({
    id: `aud-${generateId().slice(0, 8)}`,
    actor_id: actor.id,
    actor_name: actor.full_name,
    actor_role: actor.role,
    action,
    entity_type,
    entity_id,
    details,
    created_at: new Date().toISOString(),
  });
}

function pushNotification(
  db: CivicPulseDB,
  user_id: string,
  title: string,
  message: string,
  type: CivicPulseDB['notifications'][number]['type'],
  complaint_id?: string
) {
  db.notifications.unshift({
    id: `ntf-${generateId().slice(0, 8)}`,
    user_id,
    title,
    message,
    type,
    complaint_id,
    read: false,
    created_at: new Date().toISOString(),
  });
}

// ==============================================================================
// COMPLAINT LIFECYCLE
// ==============================================================================
export async function createComplaint(
  actor: Profile,
  input: {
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
): Promise<Complaint> {
  const db = await getDb();
  const now = new Date().toISOString();
  const nextNum = 100 + db.complaints.length + 1;
  const complaintNumber = `CP-2026-${nextNum}`;

  // Check duplicates automatically to flag for authority review
  const dupes = detectDuplicates({
    category: input.category,
    description: input.description,
    title: input.title,
    latitude: input.latitude,
    longitude: input.longitude,
    existingComplaints: db.complaints,
  });

  // Map suggested department
  const dept = db.departments.find((d) => d.categories.includes(input.category)) || db.departments[5];

  const prio = calculatePriority({
    severity: input.severity,
    category: input.category,
    latitude: input.latitude,
    longitude: input.longitude,
    confirmationCount: 0,
    createdAt: now,
    recurrenceCount: dupes.length,
    affectedEstimate: input.affected_estimate ?? 40,
  });

  const complaint: Complaint = {
    id: `cmp-${generateId().slice(0, 8)}`,
    complaint_number: complaintNumber,
    citizen_id: actor.id,
    citizen_name: actor.full_name,
    title: input.title.trim(),
    category: input.category,
    description: input.description.trim(),
    original_language: input.original_language,
    translated_description_en: input.translated_description_en,
    ai_summary: input.ai_summary || input.description.slice(0, 140),
    latitude: input.latitude,
    longitude: input.longitude,
    address: input.address.trim(),
    locality: input.locality.trim(),
    landmark: input.landmark?.trim(),
    severity: input.severity,
    priority_score: prio.score,
    priority_level: prio.level,
    priority_reason: prio.reason,
    priority_factors: prio.factors,
    status: 'ai_analyzed',
    department_id: dept?.id ?? null,
    confirmation_count: 0,
    affected_estimate: input.affected_estimate ?? 40,
    ai_confidence: input.ai_confidence,
    ai_provider: input.ai_provider,
    image_url: input.image_url,
    is_duplicate_flagged: dupes.length > 0 && dupes[0].matchScore >= 60,
    duplicate_of_id: dupes.length > 0 && dupes[0].matchScore >= 60 ? dupes[0].complaintId : null,
    is_demo: false,
    created_at: now,
    updated_at: now,
  };

  db.complaints.unshift(complaint);
  db.statusHistory.push(
    {
      id: `hst-${generateId().slice(0, 8)}`,
      complaint_id: complaint.id,
      status: 'submitted',
      note: `Complaint submitted by ${actor.full_name} in ${complaint.locality}.`,
      changed_by: actor.id,
      changed_by_name: actor.full_name,
      changed_by_role: actor.role,
      created_at: now,
    },
    {
      id: `hst-${generateId().slice(0, 8)}`,
      complaint_id: complaint.id,
      status: 'ai_analyzed',
      note: `AI engine (${complaint.ai_provider === 'gemini_edge' ? 'Gemini Edge' : 'Local Fallback'}) estimated ${complaint.severity} severity & priority ${complaint.priority_score}/100.${complaint.is_duplicate_flagged ? ` Flagged possible duplicate of ${dupes[0].complaintNumber}.` : ''}`,
      changed_by: 'system',
      changed_by_name: 'CivicPulse AI',
      changed_by_role: 'admin',
      created_at: new Date(Date.now() + 1000).toISOString(),
    }
  );

  // Notify citizen & admins
  pushNotification(
    db,
    actor.id,
    'Complaint Submitted Successfully',
    `${complaint.complaint_number} (${complaint.locality}) has been analyzed and routed to ${dept?.name || 'Operations'}.`,
    'status',
    complaint.id
  );
  db.users
    .filter((u) => u.profile.role === 'admin')
    .forEach((admin) => {
      pushNotification(
        db,
        admin.profile.id,
        complaint.priority_level === 'critical' ? 'Critical Complaint Received' : 'New Citizen Complaint',
        `${complaint.complaint_number}: ${complaint.title} (${complaint.locality}) — Score ${complaint.priority_score}/100.`,
        complaint.is_duplicate_flagged ? 'community' : 'alert',
        complaint.id
      );
    });

  pushAudit(db, actor, 'CREATE_COMPLAINT', 'complaint', complaint.id, `Created ${complaint.complaint_number} (${complaint.category}, ${complaint.severity}).`);
  saveDb(db);
  return complaint;
}

export async function withdrawComplaint(actor: Profile, complaintId: string): Promise<Complaint> {
  const db = await getDb();
  const c = db.complaints.find((item) => item.id === complaintId);
  if (!c) throw new Error('Complaint not found.');
  if (c.citizen_id !== actor.id && actor.role !== 'admin') {
    throw new Error('Only the complaint owner can withdraw this report.');
  }
  if (!['submitted', 'ai_analyzed', 'under_review'].includes(c.status)) {
    throw new Error('Complaints already assigned or in progress cannot be withdrawn.');
  }
  c.previous_status_before_withdraw = c.status;
  c.status = 'withdrawn';
  c.updated_at = new Date().toISOString();
  db.statusHistory.push({
    id: `hst-${generateId().slice(0, 8)}`,
    complaint_id: c.id,
    status: 'withdrawn',
    note: `Withdrawn by ${actor.full_name}.`,
    changed_by: actor.id,
    changed_by_name: actor.full_name,
    changed_by_role: actor.role,
    created_at: c.updated_at,
  });
  saveDb(db);
  return c;
}

export async function restoreWithdrawnComplaint(actor: Profile, complaintId: string): Promise<Complaint> {
  const db = await getDb();
  const c = db.complaints.find((item) => item.id === complaintId);
  if (!c) throw new Error('Complaint not found.');
  if (c.citizen_id !== actor.id && actor.role !== 'admin') throw new Error('Unauthorized.');
  if (c.status !== 'withdrawn') return c;
  c.status = c.previous_status_before_withdraw || 'under_review';
  c.previous_status_before_withdraw = null;
  c.updated_at = new Date().toISOString();
  db.statusHistory.push({
    id: `hst-${generateId().slice(0, 8)}`,
    complaint_id: c.id,
    status: c.status,
    note: `Withdrawal undone by ${actor.full_name}. Complaint restored.`,
    changed_by: actor.id,
    changed_by_name: actor.full_name,
    changed_by_role: actor.role,
    created_at: c.updated_at,
  });
  saveDb(db);
  return c;
}

export async function updateCitizenComplaintDetails(
  actor: Profile,
  complaintId: string,
  patch: { title?: string; description?: string; category?: IssueCategory }
): Promise<Complaint> {
  const db = await getDb();
  const c = db.complaints.find((i) => i.id === complaintId);
  if (!c) throw new Error('Complaint not found.');
  if (c.citizen_id !== actor.id) throw new Error('Only the complaint owner can edit this report.');
  if (!['submitted', 'ai_analyzed', 'under_review'].includes(c.status)) {
    throw new Error('Cannot edit complaint after assignment.');
  }
  if (patch.title) c.title = patch.title.trim();
  if (patch.description) c.description = patch.description.trim();
  if (patch.category) c.category = patch.category;
  c.updated_at = new Date().toISOString();
  saveDb(db);
  return c;
}

/** Community confirmation ("I also see this issue") with anti-duplicate guard */
export async function toggleCommunityConfirmation(
  actor: Profile,
  complaintId: string,
  note?: string
): Promise<{ confirmed: boolean; count: number }> {
  const db = await getDb();
  const c = db.complaints.find((i) => i.id === complaintId);
  if (!c) throw new Error('Complaint not found.');
  const existingIdx = db.confirmations.findIndex(
    (cf) => cf.complaint_id === complaintId && cf.user_id === actor.id
  );
  let confirmed = false;
  if (existingIdx >= 0) {
    db.confirmations.splice(existingIdx, 1);
    c.confirmation_count = Math.max(0, c.confirmation_count - 1);
  } else {
    db.confirmations.unshift({
      id: `cnf-${generateId().slice(0, 8)}`,
      complaint_id: complaintId,
      user_id: actor.id,
      user_name: actor.full_name,
      note: note?.trim(),
      created_at: new Date().toISOString(),
    });
    c.confirmation_count += 1;
    confirmed = true;

    if (c.citizen_id !== actor.id) {
      pushNotification(
        db,
        c.citizen_id,
        'Community Confirmation Received',
        `${actor.full_name} also confirmed ${c.complaint_number} (${c.locality}). Now at ${c.confirmation_count} confirmations.`,
        'community',
        c.id
      );
    }
  }
  // Recalculate explainable priority score dynamically
  if (!c.priority_override_reason) {
    const prio = calculatePriority({
      severity: c.severity,
      category: c.category,
      latitude: c.latitude,
      longitude: c.longitude,
      confirmationCount: c.confirmation_count,
      createdAt: c.created_at,
      affectedEstimate: c.affected_estimate,
    });
    c.priority_score = prio.score;
    c.priority_level = prio.level;
    c.priority_reason = prio.reason;
    c.priority_factors = prio.factors;
  }
  c.updated_at = new Date().toISOString();
  saveDb(db);
  return { confirmed, count: c.confirmation_count };
}

// ==============================================================================
// AUTHORITY OPERATIONS (RBAC-checked!)
// ==============================================================================
export async function assignComplaint(
  actor: Profile,
  complaintId: string,
  payload: {
    departmentId: string;
    workerId?: string | null;
    deadline?: string;
    notes?: string;
  }
): Promise<Complaint> {
  requireAuthority(actor);
  const db = await getDb();
  const c = db.complaints.find((i) => i.id === complaintId);
  if (!c) throw new Error('Complaint not found.');
  const dept = db.departments.find((d) => d.id === payload.departmentId);
  if (!dept) throw new Error('Department not found.');
  const worker = payload.workerId ? db.workers.find((w) => w.id === payload.workerId) : undefined;

  c.department_id = dept.id;
  c.assigned_worker_id = worker?.id ?? null;
  c.deadline = payload.deadline || new Date(Date.now() + dept.sla_hours * 3600000).toISOString();
  if (['submitted', 'ai_analyzed', 'under_review', 'rejected'].includes(c.status)) {
    c.status = 'assigned';
  }
  c.updated_at = new Date().toISOString();

  db.assignments.unshift({
    id: `asg-${generateId().slice(0, 8)}`,
    complaint_id: c.id,
    department_id: dept.id,
    worker_id: worker?.id ?? null,
    assigned_by: actor.id,
    deadline: c.deadline,
    notes: payload.notes,
    created_at: c.updated_at,
  });

  db.statusHistory.push({
    id: `hst-${generateId().slice(0, 8)}`,
    complaint_id: c.id,
    status: c.status,
    note: `Assigned to ${dept.name}${worker ? ` (Worker: ${worker.full_name})` : ''}.${payload.notes ? ` Note: ${payload.notes}` : ''}`,
    changed_by: actor.id,
    changed_by_name: actor.full_name,
    changed_by_role: actor.role,
    created_at: c.updated_at,
  });

  pushNotification(
    db,
    c.citizen_id,
    'Complaint Assigned to Department',
    `${c.complaint_number} has been assigned to ${dept.name}${worker ? ` (${worker.full_name})` : ''}.`,
    'assignment',
    c.id
  );
  if (worker) {
    pushNotification(
      db,
      worker.profile_id,
      'New Field Task Assigned',
      `You have been assigned ${c.complaint_number} in ${c.locality} (${c.severity.toUpperCase()}).`,
      'assignment',
      c.id
    );
  }
  pushAudit(db, actor, 'ASSIGN_COMPLAINT', 'complaint', c.id, `Assigned ${c.complaint_number} to ${dept.name}${worker ? ` / ${worker.full_name}` : ''}.`);
  saveDb(db);
  return c;
}

export async function updateComplaintStatus(
  actor: Profile,
  complaintId: string,
  status: ComplaintStatus,
  note: string
): Promise<Complaint> {
  const db = await getDb();
  const c = db.complaints.find((i) => i.id === complaintId);
  if (!c) throw new Error('Complaint not found.');

  // Role check
  if (actor.role === 'citizen') throw new Error('Unauthorized: Citizens cannot change official status.');
  if (actor.role === 'worker' && status !== 'in_progress') {
    throw new Error('Workers may mark assigned tasks as In Progress or submit resolution evidence.');
  }

  c.status = status;
  if (status === 'rejected') c.rejection_reason = note;
  if (status === 'resolved') c.resolved_at = new Date().toISOString();
  c.updated_at = new Date().toISOString();

  db.statusHistory.push({
    id: `hst-${generateId().slice(0, 8)}`,
    complaint_id: c.id,
    status,
    note: note || `Status updated to ${status}.`,
    changed_by: actor.id,
    changed_by_name: actor.full_name,
    changed_by_role: actor.role,
    created_at: c.updated_at,
  });

  pushNotification(
    db,
    c.citizen_id,
    `Status Updated: ${status.replace('_', ' ')}`,
    `${c.complaint_number}: ${note || `Moved to ${status.replace('_', ' ')}.`}`,
    'status',
    c.id
  );
  pushAudit(db, actor, 'UPDATE_STATUS', 'complaint', c.id, `${c.complaint_number} -> ${status}: ${note}`);
  saveDb(db);
  return c;
}

export async function overridePriority(
  actor: Profile,
  complaintId: string,
  newScore: number,
  reason: string
): Promise<Complaint> {
  requireAuthority(actor);
  if (!reason.trim() || reason.trim().length < 5) {
    throw new Error('An audit reason (at least 5 characters) is required to override priority.');
  }
  const db = await getDb();
  const c = db.complaints.find((i) => i.id === complaintId);
  if (!c) throw new Error('Complaint not found.');

  const clamped = Math.max(1, Math.min(100, Math.round(newScore)));
  const prev = c.priority_score;
  c.priority_score = clamped;
  c.priority_level = clamped >= 80 ? 'critical' : clamped >= 60 ? 'high' : clamped >= 38 ? 'medium' : 'low';
  c.priority_override_reason = reason.trim();
  c.priority_overridden_by = actor.full_name;
  c.priority_reason = `Overridden from ${prev} to ${clamped}/100 by ${actor.full_name}. Reason: ${reason.trim()}`;
  c.updated_at = new Date().toISOString();

  pushAudit(db, actor, 'OVERRIDE_PRIORITY', 'priority', c.id, `${c.complaint_number} priority overridden ${prev} -> ${clamped}. Reason: ${reason}`);
  saveDb(db);
  return c;
}

export async function submitResolutionEvidence(
  actor: Profile,
  complaintId: string,
  afterImageUrl: string,
  workerNotes: string
) {
  if (actor.role !== 'worker' && actor.role !== 'admin' && actor.role !== 'department_manager') {
    throw new Error('Only authorized field workers or authorities can submit resolution evidence.');
  }
  const db = await getDb();
  const c = db.complaints.find((i) => i.id === complaintId);
  if (!c) throw new Error('Complaint not found.');

  const worker =
    db.workers.find((w) => w.profile_id === actor.id) ||
    db.workers.find((w) => w.id === c.assigned_worker_id) ||
    db.workers[0];

  const aiCheck = await verifyResolutionImages({
    beforeUrl: c.image_url,
    afterUrl: afterImageUrl,
    category: c.category,
    description: c.description,
    workerNotes,
  });

  const evidence = {
    id: `ev-${generateId().slice(0, 8)}`,
    complaint_id: c.id,
    worker_id: worker.id,
    worker_name: actor.full_name,
    before_image_url: c.image_url,
    after_image_url: afterImageUrl,
    worker_notes: workerNotes.trim(),
    ai_assessment_status: aiCheck.assessmentStatus,
    ai_confidence: aiCheck.confidence,
    ai_summary: aiCheck.summary,
    ai_checks: aiCheck.checks,
    ai_provider: aiCheck.provider,
    review_status: 'pending' as const,
    submitted_at: new Date().toISOString(),
  };

  db.resolutionEvidence.unshift(evidence);
  c.status = 'resolution_submitted';
  c.updated_at = evidence.submitted_at;

  db.statusHistory.push({
    id: `hst-${generateId().slice(0, 8)}`,
    complaint_id: c.id,
    status: 'resolution_submitted',
    note: `After-repair evidence uploaded by ${actor.full_name}. AI assessment: ${aiCheck.assessmentStatus.replace(/_/g, ' ')} (${Math.round(aiCheck.confidence * 100)}%).`,
    changed_by: actor.id,
    changed_by_name: actor.full_name,
    changed_by_role: actor.role,
    created_at: evidence.submitted_at,
  });

  db.users
    .filter((u) => u.profile.role === 'admin' || u.profile.role === 'department_manager')
    .forEach((auth) => {
      pushNotification(
        db,
        auth.profile.id,
        'Resolution Evidence Ready for Review',
        `${c.complaint_number} (${c.locality}) has a new after-repair photo awaiting verification.`,
        'verification',
        c.id
      );
    });

  pushAudit(db, actor, 'SUBMIT_RESOLUTION', 'resolution', c.id, `Submitted after-repair proof for ${c.complaint_number}.`);
  saveDb(db);
  return evidence;
}

export async function reviewResolutionEvidence(
  actor: Profile,
  evidenceId: string,
  decision: 'approved' | 'rejected',
  comments: string
) {
  requireAuthority(actor);
  const db = await getDb();
  const ev = db.resolutionEvidence.find((e) => e.id === evidenceId);
  if (!ev) throw new Error('Resolution evidence record not found.');
  const c = db.complaints.find((i) => i.id === ev.complaint_id);
  if (!c) throw new Error('Associated complaint not found.');

  const now = new Date().toISOString();
  ev.review_status = decision;

  db.resolutionReviews.unshift({
    id: `rev-${generateId().slice(0, 8)}`,
    evidence_id: ev.id,
    complaint_id: c.id,
    reviewer_id: actor.id,
    reviewer_name: actor.full_name,
    decision,
    comments: comments.trim(),
    reviewed_at: now,
  });

  if (decision === 'approved') {
    c.status = 'resolved';
    c.resolved_at = now;
    const worker = db.workers.find((w) => w.id === ev.worker_id);
    if (worker) worker.completed_count += 1;
    db.statusHistory.push(
      {
        id: `hst-${generateId().slice(0, 8)}`,
        complaint_id: c.id,
        status: 'verified',
        note: `Evidence verified and approved by ${actor.full_name}.`,
        changed_by: actor.id,
        changed_by_name: actor.full_name,
        changed_by_role: actor.role,
        created_at: now,
      },
      {
        id: `hst-${generateId().slice(0, 8)}`,
        complaint_id: c.id,
        status: 'resolved',
        note: comments.trim() || 'Repair approved and complaint marked resolved.',
        changed_by: actor.id,
        changed_by_name: actor.full_name,
        changed_by_role: actor.role,
        created_at: new Date(Date.now() + 1000).toISOString(),
      }
    );
    pushNotification(
      db,
      c.citizen_id,
      'Your Issue Has Been Resolved!',
      `${c.complaint_number} (${c.locality}) was verified and closed. Please rate the repair quality!`,
      'verification',
      c.id
    );
  } else {
    c.status = 'in_progress';
    db.statusHistory.push({
      id: `hst-${generateId().slice(0, 8)}`,
      complaint_id: c.id,
      status: 'in_progress',
      note: `Resolution evidence rejected by ${actor.full_name}: ${comments.trim()}. Sent back to field crew for resubmission.`,
      changed_by: actor.id,
      changed_by_name: actor.full_name,
      changed_by_role: actor.role,
      created_at: now,
    });
    const worker = db.workers.find((w) => w.id === ev.worker_id);
    if (worker) {
      pushNotification(
        db,
        worker.profile_id,
        'Resolution Proof Rejected — Action Needed',
        `${c.complaint_number}: ${comments.trim()} Please rework and upload fresh evidence.`,
        'verification',
        c.id
      );
    }
  }

  c.updated_at = now;
  pushAudit(db, actor, decision === 'approved' ? 'APPROVE_RESOLUTION' : 'REJECT_RESOLUTION', 'resolution', c.id, `${c.complaint_number}: ${comments}`);
  saveDb(db);
  return ev;
}

export async function submitCitizenFeedback(
  actor: Profile,
  complaintId: string,
  payload: { rating: number; comment: string; issuePersists: boolean; evidenceImageUrl?: string }
) {
  const db = await getDb();
  const c = db.complaints.find((i) => i.id === complaintId);
  if (!c) throw new Error('Complaint not found.');

  const existingIdx = db.feedback.findIndex((f) => f.complaint_id === complaintId && f.citizen_id === actor.id);
  const record = {
    id: `fb-${generateId().slice(0, 8)}`,
    complaint_id: complaintId,
    citizen_id: actor.id,
    rating: payload.rating,
    comment: payload.comment.trim(),
    issue_persists: payload.issuePersists,
    evidence_image_url: payload.evidenceImageUrl,
    created_at: new Date().toISOString(),
  };
  if (existingIdx >= 0) db.feedback[existingIdx] = record;
  else db.feedback.unshift(record);

  if (payload.issuePersists) {
    c.status = 'under_review';
    c.resolved_at = null;
    c.updated_at = record.created_at;
    db.statusHistory.push({
      id: `hst-${generateId().slice(0, 8)}`,
      complaint_id: c.id,
      status: 'under_review',
      note: `Citizen reported incomplete repair (${payload.rating}★): ${payload.comment}. Reopened for authority review.`,
      changed_by: actor.id,
      changed_by_name: actor.full_name,
      changed_by_role: actor.role,
      created_at: record.created_at,
    });
    db.users
      .filter((u) => u.profile.role === 'admin')
      .forEach((admin) =>
        pushNotification(
          db,
          admin.profile.id,
          'Incomplete Repair Reported',
          `Citizen reopened ${c.complaint_number} (${c.locality}) — "${payload.comment.slice(0, 80)}"`,
          'feedback',
          c.id
        )
      );
  }
  saveDb(db);
  return record;
}

export async function addComplaintComment(
  actor: Profile,
  complaintId: string,
  content: string,
  isInternal = false
) {
  const db = await getDb();
  const comment = {
    id: `cmt-${generateId().slice(0, 8)}`,
    complaint_id: complaintId,
    user_id: actor.id,
    user_name: actor.full_name,
    user_role: actor.role as UserRole,
    content: content.trim(),
    is_internal: isInternal && (actor.role === 'admin' || actor.role === 'department_manager'),
    created_at: new Date().toISOString(),
  };
  db.comments.push(comment);
  saveDb(db);
  return comment;
}

export async function markNotificationRead(userId: string, notificationId?: string) {
  const db = await getDb();
  db.notifications.forEach((n) => {
    if (n.user_id === userId && (!notificationId || n.id === notificationId)) {
      n.read = true;
    }
  });
  saveDb(db);
}

export async function addWorker(
  actor: Profile,
  payload: Omit<Worker, 'id' | 'profile_id' | 'completed_count' | 'avg_rating' | 'created_at'>
): Promise<Worker> {
  requireAuthority(actor);
  const db = await getDb();
  const worker: Worker = {
    ...payload,
    id: `wrk-${generateId().slice(0, 8)}`,
    profile_id: `usr-wrk-${generateId().slice(0, 6)}`,
    completed_count: 0,
    avg_rating: 0,
    created_at: new Date().toISOString(),
  };
  db.workers.push(worker);
  pushAudit(db, actor, 'ADD_WORKER', 'worker', worker.id, `Added worker ${worker.full_name} (${worker.designation}).`);
  saveDb(db);
  return worker;
}

export async function updateWorkerStatus(actor: Profile, workerId: string, status: Worker['status']) {
  requireAuthority(actor);
  const db = await getDb();
  const w = db.workers.find((i) => i.id === workerId);
  if (!w) throw new Error('Worker not found.');
  w.status = status;
  saveDb(db);
  return w;
}

export async function dismissDuplicateFlag(actor: Profile, complaintId: string) {
  requireAuthority(actor);
  const db = await getDb();
  const c = db.complaints.find((i) => i.id === complaintId);
  if (!c) return;
  c.is_duplicate_flagged = false;
  pushAudit(db, actor, 'DISMISS_DUPLICATE', 'complaint', c.id, `Marked ${c.complaint_number} as distinct issue.`);
  saveDb(db);
}
