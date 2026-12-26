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
import { ESCALATION_NOTE_PREFIX } from '@/lib/sla';
import {
  clearAllStoredImages,
  deleteStoredImage,
  getStoredImage,
  saveUploadedImage,
} from './imageStorage';
import { getLiveDataRepository } from './repositories';
import { createSeedDatabase, type CivicPulseDB } from './seedData';

const STORAGE_KEY = 'civicpulse_db_v1';
const SESSION_KEY = 'civicpulse_session_user_id';

let memoryDb: CivicPulseDB | null = null;
const listeners = new Set<() => void>();

function notifyListeners() {
  listeners.forEach((fn) => fn());
}

/** Execute a live Supabase mutation and notify UI subscribers only after success. */
async function runLiveMutation<T>(fn: () => Promise<T>): Promise<T> {
  const result = await fn();
  notifyListeners();
  return result;
}

export function subscribeDB(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function cloneDb<T>(value: T): T {
  if (typeof structuredClone === 'function') return structuredClone(value);
  return JSON.parse(JSON.stringify(value));
}

function computeNextSequence(complaints: Complaint[], existing?: number): number {
  let maxNum = 100;
  for (const c of complaints) {
    const match = c.complaint_number.match(/(\d+)$/);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return Math.max(maxNum + 1, existing ?? 101);
}

/**
 * Safe transactional write: serializes & persists to localStorage FIRST.
 * Throws explicitly on QuotaExceededError or storage failure and NEVER
 * leaves mutated state committed in memoryDb if persistence failed.
 */
function commitDb(nextDb: CivicPulseDB) {
  let serialized: string;
  try {
    serialized = JSON.stringify(nextDb);
  } catch {
    throw new Error('Failed to serialize application data. Your changes were not saved.');
  }

  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, serialized);
    }
  } catch (err: unknown) {
    const name = (err as { name?: string })?.name || '';
    const isQuota =
      name === 'QuotaExceededError' ||
      name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
      String(err).toLowerCase().includes('quota');
    throw new Error(
      isQuota
        ? 'Browser storage is full. Please remove old items or contact an administrator to reset demo storage. Your changes were NOT saved.'
        : 'Unable to save changes to local browser storage. Your changes were NOT saved.'
    );
  }

  memoryDb = nextDb;
  notifyListeners();
}

/** Test-only helper to clear in-memory cache cleanly between unit tests */
export function __resetMemoryCacheForTests() {
  memoryDb = null;
}

export async function getDb(): Promise<CivicPulseDB> {
  if (memoryDb) return memoryDb;
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as CivicPulseDB;
        if (parsed && parsed.version === 1 && Array.isArray(parsed.complaints)) {
          // Non-destructive migration for existing stored data
          if (!Number.isFinite(parsed.nextComplaintSequence)) {
            parsed.nextComplaintSequence = computeNextSequence(parsed.complaints);
          }
          memoryDb = parsed;
          return parsed;
        }
      }
    }
  } catch {
    // Re-seed only if stored JSON is genuinely corrupted
  }
  const fresh = await createSeedDatabase();
  commitDb(fresh);
  return fresh;
}

/** Execute a transactional mutation on a cloned snapshot; rollback automatically on error */
async function mutateDb<T>(mutator: (draft: CivicPulseDB) => T | Promise<T>): Promise<T> {
  const current = await getDb();
  const draft = cloneDb(current);
  const result = await mutator(draft);
  commitDb(draft);
  return result;
}

export async function resetDemoDatabase(actor: Profile): Promise<CivicPulseDB> {
  requireAdmin(actor);
  const fresh = await createSeedDatabase();
  commitDb(fresh);
  await clearAllStoredImages();
  return fresh;
}

// ==============================================================================
// AUTH & SESSION (Demo local auth only — NEVER treated as production auth!)
// ==============================================================================
export function getStoredSessionUserId(): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(SESSION_KEY) : null;
  } catch {
    return null;
  }
}

export function setStoredSessionUserId(userId: string | null) {
  try {
    if (typeof localStorage === 'undefined') return;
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
  const normalized = input.email.trim().toLowerCase();
  if (input.password.length < 8) {
    throw new Error('Password must be at least 8 characters long.');
  }
  const passwordHash = await sha256(input.password);

  return mutateDb((draft) => {
    if (draft.users.some((u) => u.profile.email.toLowerCase() === normalized)) {
      throw new Error('An account with this email already exists.');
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
    draft.users.push({ profile, passwordHash });
    draft.auditLogs.unshift({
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
    setStoredSessionUserId(profile.id);
    return profile;
  });
}

export async function updateUserProfile(
  actor: Profile,
  patch: Partial<
    Pick<
      Profile,
      | 'full_name'
      | 'phone'
      | 'locality'
      | 'preferred_language'
      | 'notifications_enabled'
      | 'nearby_alerts_enabled'
    >
  >
): Promise<Profile> {
  return mutateDb((draft) => {
    const rec = draft.users.find((u) => u.profile.id === actor.id);
    if (!rec) throw new Error('User profile not found.');
    // Never allow role or department escalation through profile update
    rec.profile = {
      ...rec.profile,
      ...patch,
      role: rec.profile.role,
      department_id: rec.profile.department_id,
      updated_at: new Date().toISOString(),
    };
    return rec.profile;
  });
}

// ==============================================================================
// RBAC & DEPARTMENT ISOLATION HELPERS (enforced at service layer!)
// ==============================================================================
export function requireAdmin(actor: Profile) {
  if (actor.role !== 'admin') {
    throw new Error('Unauthorized: Municipal Administrator role required.');
  }
}

export function requireAuthority(actor: Profile) {
  if (actor.role !== 'admin' && actor.role !== 'department_manager') {
    throw new Error('Unauthorized: Municipal authority role required.');
  }
}

export function requireDepartmentScope(actor: Profile, departmentId?: string | null) {
  requireAuthority(actor);
  if (actor.role === 'admin') return;
  if (!actor.department_id) {
    throw new Error('Unauthorized: Department manager has no assigned department.');
  }
  if (!departmentId || actor.department_id !== departmentId) {
    throw new Error('Unauthorized: You can only manage records in your assigned department.');
  }
}

export function canManageDepartment(actor: Profile, departmentId?: string | null): boolean {
  if (actor.role === 'admin') return true;
  if (actor.role === 'department_manager') {
    return Boolean(actor.department_id && departmentId && actor.department_id === departmentId);
  }
  return false;
}

export function scopeComplaintsForAuthority(actor: Profile, complaints: Complaint[]): Complaint[] {
  if (actor.role === 'admin') return complaints;
  if (actor.role === 'department_manager') {
    if (!actor.department_id) return [];
    return complaints.filter((c) => c.department_id === actor.department_id);
  }
  return [];
}

export function scopeWorkersForAuthority(actor: Profile, workers: Worker[]): Worker[] {
  if (actor.role === 'admin') return workers;
  if (actor.role === 'department_manager') {
    if (!actor.department_id) return [];
    return workers.filter((w) => w.department_id === actor.department_id);
  }
  return [];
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

/** Respect recipient's notification preferences (`notifications_enabled`, `nearby_alerts_enabled`) */
function pushNotification(
  db: CivicPulseDB,
  user_id: string,
  title: string,
  message: string,
  type: CivicPulseDB['notifications'][number]['type'],
  complaint_id?: string
) {
  const recipient = db.users.find((u) => u.profile.id === user_id)?.profile;
  if (recipient) {
    if (!recipient.notifications_enabled && type !== 'verification') return;
    if (type === 'alert' && !recipient.nearby_alerts_enabled) return;
  }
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

function recalculateWorkerAverageRating(db: CivicPulseDB, workerId?: string | null) {
  if (!workerId) return;
  const worker = db.workers.find((w) => w.id === workerId);
  if (!worker) return;
  const workerComplaintIds = new Set(
    db.complaints.filter((c) => c.assigned_worker_id === worker.id).map((c) => c.id)
  );
  const ratings = db.feedback.filter((f) => workerComplaintIds.has(f.complaint_id));
  if (ratings.length === 0) {
    worker.avg_rating = 0;
  } else {
    const sum = ratings.reduce((acc, r) => acc + r.rating, 0);
    worker.avg_rating = Number((sum / ratings.length).toFixed(2));
  }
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
  const liveRepo = getLiveDataRepository();
  if (liveRepo) {
    return runLiveMutation(() => liveRepo.createComplaint(actor, input));
  }

  // Offload large uploaded photo into IndexedDB BEFORE saving JSON metadata
  const storedImageRef = await saveUploadedImage(input.image_url);

  try {
    return await mutateDb((draft) => {
      const now = new Date().toISOString();
      const seq = computeNextSequence(draft.complaints, draft.nextComplaintSequence);
      draft.nextComplaintSequence = seq + 1;
      const complaintNumber = `CP-2026-${seq}`;

      // Check duplicates automatically to flag for authority review
      const dupes = detectDuplicates({
        category: input.category,
        description: input.description,
        title: input.title,
        latitude: input.latitude,
        longitude: input.longitude,
        existingComplaints: draft.complaints,
      });

      const dept =
        draft.departments.find((d) => d.categories.includes(input.category)) ||
        draft.departments[5];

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
        image_url: storedImageRef,
        is_duplicate_flagged: dupes.length > 0 && dupes[0].matchScore >= 60,
        duplicate_of_id:
          dupes.length > 0 && dupes[0].matchScore >= 60 ? dupes[0].complaintId : null,
        is_demo: false,
        created_at: now,
        updated_at: now,
      };

      draft.complaints.unshift(complaint);
      draft.statusHistory.push(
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

      // Notify citizen, admins, and the routed department manager
      pushNotification(
        draft,
        actor.id,
        'Complaint Submitted Successfully',
        `${complaint.complaint_number} (${complaint.locality}) has been analyzed and routed to ${dept?.name || 'Operations'}.`,
        'status',
        complaint.id
      );
      draft.users
        .filter(
          (u) =>
            u.profile.role === 'admin' ||
            (u.profile.role === 'department_manager' &&
              u.profile.department_id === dept?.id)
        )
        .forEach((staff) => {
          pushNotification(
            draft,
            staff.profile.id,
            complaint.priority_level === 'critical'
              ? 'Critical Complaint Received'
              : 'New Citizen Complaint',
            `${complaint.complaint_number}: ${complaint.title} (${complaint.locality}) — Score ${complaint.priority_score}/100.`,
            complaint.is_duplicate_flagged ? 'community' : 'alert',
            complaint.id
          );
        });

      pushAudit(
        draft,
        actor,
        'CREATE_COMPLAINT',
        'complaint',
        complaint.id,
        `Created ${complaint.complaint_number} (${complaint.category}, ${complaint.severity}).`
      );
      return complaint;
    });
  } catch (err) {
    // Cleanup orphaned IndexedDB image if metadata save failed
    await deleteStoredImage(storedImageRef);
    throw err;
  }
}

export async function withdrawComplaint(actor: Profile, complaintId: string): Promise<Complaint> {
  const liveRepo = getLiveDataRepository();
  if (liveRepo) {
    await runLiveMutation(() => liveRepo.withdrawComplaint(actor, complaintId));
    return {} as Complaint;
  }
  return mutateDb((draft) => {
    const c = draft.complaints.find((item) => item.id === complaintId);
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
    draft.statusHistory.push({
      id: `hst-${generateId().slice(0, 8)}`,
      complaint_id: c.id,
      status: 'withdrawn',
      note: `Withdrawn by ${actor.full_name}.`,
      changed_by: actor.id,
      changed_by_name: actor.full_name,
      changed_by_role: actor.role,
      created_at: c.updated_at,
    });
    pushAudit(draft, actor, 'WITHDRAW_COMPLAINT', 'complaint', c.id, `Withdrew ${c.complaint_number}.`);
    return c;
  });
}

export async function restoreWithdrawnComplaint(
  actor: Profile,
  complaintId: string
): Promise<Complaint> {
  const liveRepo = getLiveDataRepository();
  if (liveRepo) {
    await runLiveMutation(() => liveRepo.restoreComplaint(actor, complaintId));
    return {} as Complaint;
  }
  return mutateDb((draft) => {
    const c = draft.complaints.find((item) => item.id === complaintId);
    if (!c) throw new Error('Complaint not found.');
    if (c.citizen_id !== actor.id && actor.role !== 'admin') throw new Error('Unauthorized.');
    if (c.status !== 'withdrawn') return c;
    c.status = c.previous_status_before_withdraw || 'under_review';
    c.previous_status_before_withdraw = null;
    c.updated_at = new Date().toISOString();
    draft.statusHistory.push({
      id: `hst-${generateId().slice(0, 8)}`,
      complaint_id: c.id,
      status: c.status,
      note: `Withdrawal undone by ${actor.full_name}. Complaint restored.`,
      changed_by: actor.id,
      changed_by_name: actor.full_name,
      changed_by_role: actor.role,
      created_at: c.updated_at,
    });
    pushAudit(draft, actor, 'RESTORE_COMPLAINT', 'complaint', c.id, `Restored ${c.complaint_number}.`);
    return c;
  });
}

export async function updateCitizenComplaintDetails(
  actor: Profile,
  complaintId: string,
  patch: { title?: string; description?: string; category?: IssueCategory }
): Promise<Complaint> {
  const liveRepo = getLiveDataRepository();
  if (liveRepo) {
    await runLiveMutation(() => liveRepo.editComplaint(actor, complaintId, patch));
    return {} as Complaint;
  }
  return mutateDb((draft) => {
    const c = draft.complaints.find((i) => i.id === complaintId);
    if (!c) throw new Error('Complaint not found.');
    if (c.citizen_id !== actor.id) {
      throw new Error('Only the complaint owner can edit this report.');
    }
    if (!['submitted', 'ai_analyzed', 'under_review'].includes(c.status)) {
      throw new Error('Cannot edit complaint after assignment.');
    }
    const changes: string[] = [];
    if (patch.title && patch.title.trim() !== c.title) {
      c.title = patch.title.trim();
      changes.push('title');
    }
    if (patch.description && patch.description.trim() !== c.description) {
      c.description = patch.description.trim();
      changes.push('description');
    }
    if (patch.category && patch.category !== c.category) {
      c.category = patch.category;
      changes.push('category');
    }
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
    if (changes.length > 0) {
      draft.statusHistory.push({
        id: `hst-${generateId().slice(0, 8)}`,
        complaint_id: c.id,
        status: c.status,
        note: `Citizen edited complaint (${changes.join(', ')}). Priority refreshed to ${c.priority_score}/100.`,
        changed_by: actor.id,
        changed_by_name: actor.full_name,
        changed_by_role: actor.role,
        created_at: c.updated_at,
      });
    }
    return c;
  });
}

/** Community confirmation ("I also see this issue") with anti-duplicate guard */
export async function toggleCommunityConfirmation(
  actor: Profile,
  complaintId: string,
  note?: string
): Promise<{ confirmed: boolean; count: number }> {
  const liveRepo = getLiveDataRepository();
  if (liveRepo) {
    return runLiveMutation(() => liveRepo.toggleConfirmation(actor, complaintId, note));
  }
  return mutateDb((draft) => {
    const c = draft.complaints.find((i) => i.id === complaintId);
    if (!c) throw new Error('Complaint not found.');
    if (c.status === 'withdrawn' || c.status === 'rejected') {
      throw new Error('Cannot confirm a withdrawn or rejected complaint.');
    }
    const existingIdx = draft.confirmations.findIndex(
      (cf) => cf.complaint_id === complaintId && cf.user_id === actor.id
    );
    let confirmed = false;
    if (existingIdx >= 0) {
      draft.confirmations.splice(existingIdx, 1);
      c.confirmation_count = Math.max(0, c.confirmation_count - 1);
    } else {
      draft.confirmations.unshift({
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
          draft,
          c.citizen_id,
          'Community Confirmation Received',
          `${actor.full_name} also confirmed ${c.complaint_number} (${c.locality}). Now at ${c.confirmation_count} confirmations.`,
          'community',
          c.id
        );
      }
    }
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
    return { confirmed, count: c.confirmation_count };
  });
}

// ==============================================================================
// AUTHORITY OPERATIONS (Strict RBAC + Department Isolation!)
// ==============================================================================
function applySingleAssignment(
  draft: CivicPulseDB,
  actor: Profile,
  complaint: Complaint,
  payload: {
    departmentId: string;
    workerId?: string | null; // undefined = preserve existing worker (if compatible with dept)
    deadline?: string;
    notes?: string;
  }
) {
  // Check existing scope before allowing reassignment
  requireDepartmentScope(actor, complaint.department_id);
  // Department managers cannot transfer tickets outside their assigned department
  if (actor.role === 'department_manager' && payload.departmentId !== actor.department_id) {
    throw new Error('Department managers cannot reassign complaints to another department.');
  }

  const dept = draft.departments.find((d) => d.id === payload.departmentId);
  if (!dept) throw new Error('Department not found.');

  let resolvedWorkerId: string | null = complaint.assigned_worker_id ?? null;
  if (payload.workerId !== undefined) {
    if (payload.workerId === null || payload.workerId === '') {
      resolvedWorkerId = null;
    } else {
      const w = draft.workers.find((item) => item.id === payload.workerId);
      if (!w) throw new Error('Selected worker not found.');
      if (w.department_id !== dept.id) {
        throw new Error(`Worker ${w.full_name} does not belong to ${dept.name}.`);
      }
      resolvedWorkerId = w.id;
    }
  } else if (resolvedWorkerId) {
    // Bulk assign: preserve worker ONLY if they belong to the target department
    const existingWorker = draft.workers.find((w) => w.id === resolvedWorkerId);
    if (!existingWorker || existingWorker.department_id !== dept.id) {
      resolvedWorkerId = null;
    }
  }

  const worker = resolvedWorkerId
    ? draft.workers.find((w) => w.id === resolvedWorkerId)
    : undefined;

  complaint.department_id = dept.id;
  complaint.assigned_worker_id = worker?.id ?? null;
  complaint.deadline =
    payload.deadline || new Date(Date.now() + dept.sla_hours * 3600000).toISOString();
  if (['submitted', 'ai_analyzed', 'under_review', 'rejected'].includes(complaint.status)) {
    complaint.status = 'assigned';
  }
  complaint.updated_at = new Date().toISOString();

  draft.assignments.unshift({
    id: `asg-${generateId().slice(0, 8)}`,
    complaint_id: complaint.id,
    department_id: dept.id,
    worker_id: worker?.id ?? null,
    assigned_by: actor.id,
    deadline: complaint.deadline,
    notes: payload.notes,
    created_at: complaint.updated_at,
  });

  draft.statusHistory.push({
    id: `hst-${generateId().slice(0, 8)}`,
    complaint_id: complaint.id,
    status: complaint.status,
    note: `Assigned to ${dept.name}${worker ? ` (Worker: ${worker.full_name})` : ''}.${payload.notes ? ` Note: ${payload.notes}` : ''}`,
    changed_by: actor.id,
    changed_by_name: actor.full_name,
    changed_by_role: actor.role,
    created_at: complaint.updated_at,
  });

  pushNotification(
    draft,
    complaint.citizen_id,
    'Complaint Assigned to Department',
    `${complaint.complaint_number} has been assigned to ${dept.name}${worker ? ` (${worker.full_name})` : ''}.`,
    'assignment',
    complaint.id
  );
  if (worker) {
    pushNotification(
      draft,
      worker.profile_id,
      'New Field Task Assigned',
      `You have been assigned ${complaint.complaint_number} in ${complaint.locality} (${complaint.severity.toUpperCase()}).`,
      'assignment',
      complaint.id
    );
  }
  pushAudit(
    draft,
    actor,
    'ASSIGN_COMPLAINT',
    'complaint',
    complaint.id,
    `Assigned ${complaint.complaint_number} to ${dept.name}${worker ? ` / ${worker.full_name}` : ''}.`
  );
}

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
  const liveRepo = getLiveDataRepository();
  if (liveRepo) {
    await runLiveMutation(() => liveRepo.assignComplaint(actor, complaintId, payload));
    return {} as Complaint;
  }
  return mutateDb((draft) => {
    const c = draft.complaints.find((i) => i.id === complaintId);
    if (!c) throw new Error('Complaint not found.');
    applySingleAssignment(draft, actor, c, payload);
    return c;
  });
}

/** Deterministic single-save bulk assignment that preserves compatible worker assignments */
export async function bulkAssignComplaints(
  actor: Profile,
  complaintIds: string[],
  payload: { departmentId: string; notes?: string }
): Promise<{ updated: number }> {
  const liveRepo = getLiveDataRepository();
  if (liveRepo) {
    return runLiveMutation(() => liveRepo.bulkAssignComplaints(actor, complaintIds, payload));
  }
  return mutateDb((draft) => {
    requireAuthority(actor);
    const uniqueIds = Array.from(new Set(complaintIds));
    if (uniqueIds.length === 0) return { updated: 0 };
    for (const id of uniqueIds) {
      const c = draft.complaints.find((item) => item.id === id);
      if (!c) throw new Error(`Complaint ${id} not found.`);
      // Omitting workerId explicitly preserves existing compatible worker assignments!
      applySingleAssignment(draft, actor, c, {
        departmentId: payload.departmentId,
        notes: payload.notes || 'Bulk assignment',
      });
    }
    return { updated: uniqueIds.length };
  });
}

export async function updateComplaintStatus(
  actor: Profile,
  complaintId: string,
  status: ComplaintStatus,
  note: string
): Promise<Complaint> {
  const liveRepo = getLiveDataRepository();
  if (liveRepo) {
    await runLiveMutation(() => liveRepo.updateStatus(actor, complaintId, status, note));
    return {} as Complaint;
  }
  return mutateDb((draft) => {
    const c = draft.complaints.find((i) => i.id === complaintId);
    if (!c) throw new Error('Complaint not found.');

    if (actor.role === 'citizen') {
      throw new Error('Unauthorized: Citizens cannot change official status.');
    }
    if (actor.role === 'worker') {
      const myWorker = draft.workers.find((w) => w.profile_id === actor.id);
      if (!myWorker || c.assigned_worker_id !== myWorker.id) {
        throw new Error('Unauthorized: Workers can only update their own assigned tasks.');
      }
      if (status !== 'in_progress') {
        throw new Error('Workers may mark assigned tasks as In Progress or submit resolution evidence.');
      }
    } else {
      requireDepartmentScope(actor, c.department_id);
    }

    c.status = status;
    if (status === 'rejected') c.rejection_reason = note;
    if (status === 'resolved') c.resolved_at = new Date().toISOString();
    c.updated_at = new Date().toISOString();

    draft.statusHistory.push({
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
      draft,
      c.citizen_id,
      `Status Updated: ${status.replace('_', ' ')}`,
      `${c.complaint_number}: ${note || `Moved to ${status.replace('_', ' ')}.`}`,
      'status',
      c.id
    );
    pushAudit(
      draft,
      actor,
      'UPDATE_STATUS',
      'complaint',
      c.id,
      `${c.complaint_number} -> ${status}: ${note}`
    );
    return c;
  });
}

/** Deterministic single-save bulk status update */
export async function bulkUpdateComplaintStatus(
  actor: Profile,
  complaintIds: string[],
  status: ComplaintStatus,
  note: string
): Promise<{ updated: number }> {
  const liveRepo = getLiveDataRepository();
  if (liveRepo) {
    requireAuthority(actor);
    const uniqueIds = Array.from(new Set(complaintIds));
    await runLiveMutation(async () => {
      for (const id of uniqueIds) {
        await liveRepo.updateStatus(actor, id, status, note);
      }
    });
    return { updated: uniqueIds.length };
  }
  return mutateDb((draft) => {
    requireAuthority(actor);
    const uniqueIds = Array.from(new Set(complaintIds));
    const now = new Date().toISOString();
    for (const id of uniqueIds) {
      const c = draft.complaints.find((item) => item.id === id);
      if (!c) throw new Error(`Complaint ${id} not found.`);
      requireDepartmentScope(actor, c.department_id);
      c.status = status;
      if (status === 'rejected') c.rejection_reason = note;
      if (status === 'resolved') c.resolved_at = now;
      c.updated_at = now;
      draft.statusHistory.push({
        id: `hst-${generateId().slice(0, 8)}`,
        complaint_id: c.id,
        status,
        note,
        changed_by: actor.id,
        changed_by_name: actor.full_name,
        changed_by_role: actor.role,
        created_at: now,
      });
      pushNotification(
        draft,
        c.citizen_id,
        `Status Updated: ${status.replace('_', ' ')}`,
        `${c.complaint_number}: ${note}`,
        'status',
        c.id
      );
      pushAudit(draft, actor, 'BULK_UPDATE_STATUS', 'complaint', c.id, `${c.complaint_number} -> ${status}`);
    }
    return { updated: uniqueIds.length };
  });
}

export async function overridePriority(
  actor: Profile,
  complaintId: string,
  newScore: number,
  reason: string
): Promise<Complaint> {
  if (!reason.trim() || reason.trim().length < 5) {
    throw new Error('An audit reason (at least 5 characters) is required to override priority.');
  }
  const liveRepo = getLiveDataRepository();
  if (liveRepo) {
    await runLiveMutation(() => liveRepo.overridePriority(actor, complaintId, newScore, reason));
    return {} as Complaint;
  }
  return mutateDb((draft) => {
    const c = draft.complaints.find((i) => i.id === complaintId);
    if (!c) throw new Error('Complaint not found.');
    requireDepartmentScope(actor, c.department_id);

    const clamped = Math.max(1, Math.min(100, Math.round(newScore)));
    const prev = c.priority_score;
    c.priority_score = clamped;
    c.priority_level =
      clamped >= 80 ? 'critical' : clamped >= 60 ? 'high' : clamped >= 38 ? 'medium' : 'low';
    c.priority_override_reason = reason.trim();
    c.priority_overridden_by = actor.full_name;
    c.priority_reason = `Overridden from ${prev} to ${clamped}/100 by ${actor.full_name}. Reason: ${reason.trim()}`;
    c.updated_at = new Date().toISOString();

    draft.statusHistory.push({
      id: `hst-${generateId().slice(0, 8)}`,
      complaint_id: c.id,
      status: c.status,
      note: `Priority score overridden from ${prev} to ${clamped}/100 by ${actor.full_name}. Reason: ${reason.trim()}`,
      changed_by: actor.id,
      changed_by_name: actor.full_name,
      changed_by_role: actor.role,
      created_at: c.updated_at,
    });
    pushAudit(
      draft,
      actor,
      'OVERRIDE_PRIORITY',
      'priority',
      c.id,
      `${c.complaint_number} priority overridden ${prev} -> ${clamped}. Reason: ${reason}`
    );
    return c;
  });
}

export async function escalateComplaint(
  actor: Profile,
  complaintId: string,
  reason: string
): Promise<Complaint> {
  const cleanReason = reason.trim();
  if (cleanReason.length < 5) {
    throw new Error('An escalation reason (at least 5 characters) is required.');
  }
  const liveRepo = getLiveDataRepository();
  if (liveRepo) {
    await runLiveMutation(() => liveRepo.escalateComplaint(actor, complaintId, cleanReason));
    return {} as Complaint;
  }
  return mutateDb((draft) => {
    const c = draft.complaints.find((i) => i.id === complaintId);
    if (!c) throw new Error('Complaint not found.');
    requireDepartmentScope(actor, c.department_id);
    if (['resolved', 'withdrawn', 'rejected'].includes(c.status)) {
      throw new Error('Closed complaints cannot be escalated.');
    }

    const now = new Date().toISOString();
    const prevScore = c.priority_score;
    const nextScore = Math.min(100, Math.max(prevScore, 80));
    if (nextScore > prevScore) {
      c.priority_score = nextScore;
      c.priority_level = 'critical';
      c.priority_override_reason = `Elevated via SLA escalation: ${cleanReason}`;
      c.priority_overridden_by = actor.full_name;
    }
    c.updated_at = now;

    draft.statusHistory.push({
      id: `hst-${generateId().slice(0, 8)}`,
      complaint_id: c.id,
      status: c.status,
      note: `${ESCALATION_NOTE_PREFIX} Escalated by ${actor.full_name} (${actor.role.replace('_', ' ')}): ${cleanReason}`,
      changed_by: actor.id,
      changed_by_name: actor.full_name,
      changed_by_role: actor.role,
      created_at: now,
    });

    // Notify admins, relevant department managers, and assigned worker
    draft.users
      .filter(
        (u) =>
          u.profile.id !== actor.id &&
          (u.profile.role === 'admin' ||
            (u.profile.role === 'department_manager' &&
              u.profile.department_id === c.department_id))
      )
      .forEach((auth) => {
        pushNotification(
          draft,
          auth.profile.id,
          `SLA Escalation: ${c.complaint_number}`,
          `${actor.full_name} escalated ${c.title}: ${cleanReason}`,
          'alert',
          c.id
        );
      });
    if (c.assigned_worker_id) {
      const w = draft.workers.find((x) => x.id === c.assigned_worker_id);
      if (w?.profile_id && w.profile_id !== actor.id) {
        pushNotification(
          draft,
          w.profile_id,
          `Task Escalated: ${c.complaint_number}`,
          `Priority elevated due to SLA delay: ${cleanReason}`,
          'alert',
          c.id
        );
      }
    }

    pushAudit(
      draft,
      actor,
      'ESCALATE_COMPLAINT',
      'complaint',
      c.id,
      `${c.complaint_number} escalated (${prevScore} -> ${c.priority_score}): ${cleanReason}`
    );
    return c;
  });
}

export async function submitResolutionEvidence(
  actor: Profile,
  complaintId: string,
  afterImageUrl: string,
  workerNotes: string
) {
  const liveRepo = getLiveDataRepository();
  if (liveRepo) {
    return runLiveMutation(() => liveRepo.submitEvidence(actor, complaintId, afterImageUrl, workerNotes));
  }

  if (actor.role !== 'worker' && actor.role !== 'admin' && actor.role !== 'department_manager') {
    throw new Error('Only authorized field workers or authorities can submit resolution evidence.');
  }

  const currentDb = await getDb();
  const target = currentDb.complaints.find((i) => i.id === complaintId);
  if (!target) throw new Error('Complaint not found.');
  if (['resolution_submitted', 'verified', 'resolved', 'withdrawn', 'rejected'].includes(target.status)) {
    throw new Error('Repair evidence cannot be submitted for this complaint in its current status.');
  }

  if (actor.role === 'worker') {
    const myWorker = currentDb.workers.find((w) => w.profile_id === actor.id);
    if (!myWorker || target.assigned_worker_id !== myWorker.id) {
      throw new Error('Unauthorized: You can only submit repair evidence for your assigned tasks.');
    }
  } else {
    requireDepartmentScope(actor, target.department_id);
  }

  // Phase 2 QA fix: hydrate idb:// image reference before canvas pixel comparison
  const hydratedBeforeUrl = await getStoredImage(target.image_url);
  const aiCheck = await verifyResolutionImages({
    beforeUrl: hydratedBeforeUrl || target.image_url,
    afterUrl: afterImageUrl,
    category: target.category,
    description: target.description,
    workerNotes,
    language: actor.preferred_language || 'en',
  });

  const storedAfterRef = await saveUploadedImage(afterImageUrl);

  try {
    return await mutateDb((draft) => {
      const c = draft.complaints.find((i) => i.id === complaintId);
      if (!c) throw new Error('Complaint not found.');
      const worker =
        draft.workers.find((w) => w.profile_id === actor.id) ||
        draft.workers.find((w) => w.id === c.assigned_worker_id) ||
        draft.workers[0];

      const evidence = {
        id: `ev-${generateId().slice(0, 8)}`,
        complaint_id: c.id,
        worker_id: worker.id,
        worker_name: actor.full_name,
        before_image_url: c.image_url,
        after_image_url: storedAfterRef,
        worker_notes: workerNotes.trim(),
        ai_assessment_status: aiCheck.assessmentStatus,
        ai_confidence: aiCheck.confidence,
        ai_summary: aiCheck.summary,
        ai_checks: aiCheck.checks,
        ai_provider: aiCheck.provider,
        review_status: 'pending' as const,
        submitted_at: new Date().toISOString(),
      };

      draft.resolutionEvidence.unshift(evidence);
      c.status = 'resolution_submitted';
      c.updated_at = evidence.submitted_at;

      draft.statusHistory.push({
        id: `hst-${generateId().slice(0, 8)}`,
        complaint_id: c.id,
        status: 'resolution_submitted',
        note: `After-repair evidence uploaded by ${actor.full_name}. AI assessment: ${aiCheck.assessmentStatus.replace(/_/g, ' ')} (${Math.round(aiCheck.confidence * 100)}%).`,
        changed_by: actor.id,
        changed_by_name: actor.full_name,
        changed_by_role: actor.role,
        created_at: evidence.submitted_at,
      });

      draft.users
        .filter(
          (u) =>
            u.profile.role === 'admin' ||
            (u.profile.role === 'department_manager' &&
              u.profile.department_id === c.department_id)
        )
        .forEach((auth) => {
          pushNotification(
            draft,
            auth.profile.id,
            'Resolution Evidence Ready for Review',
            `${c.complaint_number} (${c.locality}) has a new after-repair photo awaiting verification.`,
            'verification',
            c.id
          );
        });

      pushAudit(
        draft,
        actor,
        'SUBMIT_RESOLUTION',
        'resolution',
        c.id,
        `Submitted after-repair proof for ${c.complaint_number}.`
      );
      return evidence;
    });
  } catch (err) {
    await deleteStoredImage(storedAfterRef);
    throw err;
  }
}

export async function reviewResolutionEvidence(
  actor: Profile,
  evidenceId: string,
  decision: 'approved' | 'rejected',
  comments: string
) {
  const liveRepo = getLiveDataRepository();
  if (liveRepo) {
    await runLiveMutation(() => liveRepo.reviewEvidence(actor, evidenceId, decision, comments));
    return {} as any;
  }
  return mutateDb((draft) => {
    const ev = draft.resolutionEvidence.find((e) => e.id === evidenceId);
    if (!ev) throw new Error('Resolution evidence record not found.');
    const c = draft.complaints.find((i) => i.id === ev.complaint_id);
    if (!c) throw new Error('Associated complaint not found.');
    requireDepartmentScope(actor, c.department_id);

    const now = new Date().toISOString();
    ev.review_status = decision;

    draft.resolutionReviews.unshift({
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
      const worker = draft.workers.find((w) => w.id === ev.worker_id);
      if (worker) worker.completed_count += 1;
      draft.statusHistory.push(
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
        draft,
        c.citizen_id,
        'Your Issue Has Been Resolved!',
        `${c.complaint_number} (${c.locality}) was verified and closed. Please rate the repair quality!`,
        'verification',
        c.id
      );
      if (worker) {
        pushNotification(
          draft,
          worker.profile_id,
          'Repair Proof Approved',
          `${c.complaint_number}: ${comments.trim() || 'Great work — verified and closed.'}`,
          'verification',
          c.id
        );
      }
    } else {
      c.status = 'in_progress';
      draft.statusHistory.push({
        id: `hst-${generateId().slice(0, 8)}`,
        complaint_id: c.id,
        status: 'in_progress',
        note: `Resolution evidence rejected by ${actor.full_name}: ${comments.trim()}. Sent back to field crew for resubmission.`,
        changed_by: actor.id,
        changed_by_name: actor.full_name,
        changed_by_role: actor.role,
        created_at: now,
      });
      const worker = draft.workers.find((w) => w.id === ev.worker_id);
      if (worker) {
        pushNotification(
          draft,
          worker.profile_id,
          'Resolution Proof Rejected — Action Needed',
          `${c.complaint_number}: ${comments.trim()} Please rework and upload fresh evidence.`,
          'verification',
          c.id
        );
      }
    }

    c.updated_at = now;
    pushAudit(
      draft,
      actor,
      decision === 'approved' ? 'APPROVE_RESOLUTION' : 'REJECT_RESOLUTION',
      'resolution',
      c.id,
      `${c.complaint_number}: ${comments}`
    );
    return ev;
  });
}

export async function submitCitizenFeedback(
  actor: Profile,
  complaintId: string,
  payload: { rating: number; comment: string; issuePersists: boolean; evidenceImageUrl?: string }
) {
  const liveRepo = getLiveDataRepository();
  if (liveRepo) {
    await runLiveMutation(() => liveRepo.submitFeedback(actor, complaintId, payload));
    return {} as any;
  }
  const storedEvidenceRef = payload.evidenceImageUrl
    ? await saveUploadedImage(payload.evidenceImageUrl)
    : undefined;

  try {
    return await mutateDb((draft) => {
      const c = draft.complaints.find((i) => i.id === complaintId);
      if (!c) throw new Error('Complaint not found.');
      if (c.citizen_id !== actor.id) {
        throw new Error('Only the complaint owner can submit resolution feedback.');
      }

      const existingIdx = draft.feedback.findIndex(
        (f) => f.complaint_id === complaintId && f.citizen_id === actor.id
      );
      const record = {
        id: `fb-${generateId().slice(0, 8)}`,
        complaint_id: complaintId,
        citizen_id: actor.id,
        rating: payload.rating,
        comment: payload.comment.trim(),
        issue_persists: payload.issuePersists,
        evidence_image_url: storedEvidenceRef,
        created_at: new Date().toISOString(),
      };
      if (existingIdx >= 0) draft.feedback[existingIdx] = record;
      else draft.feedback.unshift(record);

      // Recalculate assigned worker rating from actual feedback
      recalculateWorkerAverageRating(draft, c.assigned_worker_id);

      if (payload.issuePersists) {
        c.status = 'under_review';
        c.resolved_at = null;
        c.updated_at = record.created_at;
        draft.statusHistory.push({
          id: `hst-${generateId().slice(0, 8)}`,
          complaint_id: c.id,
          status: 'under_review',
          note: `Citizen reported incomplete repair (${payload.rating}★): ${payload.comment}${storedEvidenceRef ? ' [Supporting photo attached]' : ''}. Reopened for authority review.`,
          changed_by: actor.id,
          changed_by_name: actor.full_name,
          changed_by_role: actor.role,
          created_at: record.created_at,
        });

        // Notify admins, department manager, AND assigned worker
        draft.users
          .filter(
            (u) =>
              u.profile.role === 'admin' ||
              (u.profile.role === 'department_manager' &&
                u.profile.department_id === c.department_id)
          )
          .forEach((auth) =>
            pushNotification(
              draft,
              auth.profile.id,
              'Incomplete Repair Reported — Reopened',
              `Citizen reopened ${c.complaint_number} (${c.locality}): "${payload.comment.slice(0, 80)}"`,
              'feedback',
              c.id
            )
          );
        if (c.assigned_worker_id) {
          const worker = draft.workers.find((w) => w.id === c.assigned_worker_id);
          if (worker) {
            pushNotification(
              draft,
              worker.profile_id,
              'Task Reopened by Citizen',
              `${c.complaint_number} (${c.locality}) was flagged as incomplete: "${payload.comment.slice(0, 80)}"`,
              'feedback',
              c.id
            );
          }
        }
        pushAudit(
          draft,
          actor,
          'REOPEN_COMPLAINT',
          'complaint',
          c.id,
          `Citizen reopened ${c.complaint_number} (${payload.rating}★).`
        );
      }
      return record;
    });
  } catch (err) {
    if (storedEvidenceRef) await deleteStoredImage(storedEvidenceRef);
    throw err;
  }
}

export async function addComplaintComment(
  actor: Profile,
  complaintId: string,
  content: string,
  isInternal = false
) {
  const liveRepo = getLiveDataRepository();
  if (liveRepo) {
    await runLiveMutation(() => liveRepo.addComment(actor, complaintId, content, isInternal));
    return {} as any;
  }
  return mutateDb((draft) => {
    const c = draft.complaints.find((i) => i.id === complaintId);
    if (!c) throw new Error('Complaint not found.');
    if (actor.role === 'department_manager') {
      requireDepartmentScope(actor, c.department_id);
    }
    const comment = {
      id: `cmt-${generateId().slice(0, 8)}`,
      complaint_id: complaintId,
      user_id: actor.id,
      user_name: actor.full_name,
      user_role: actor.role as UserRole,
      content: content.trim(),
      is_internal:
        isInternal && (actor.role === 'admin' || actor.role === 'department_manager'),
      created_at: new Date().toISOString(),
    };
    draft.comments.push(comment);
    return comment;
  });
}

export async function markNotificationRead(userId: string, notificationId?: string) {
  const liveRepo = getLiveDataRepository();
  if (liveRepo) {
    await runLiveMutation(() => liveRepo.markNotificationRead(userId, notificationId));
    return;
  }
  return mutateDb((draft) => {
    draft.notifications.forEach((n) => {
      if (n.user_id === userId && (!notificationId || n.id === notificationId)) {
        n.read = true;
      }
    });
  });
}

export async function addWorker(
  actor: Profile,
  payload: Omit<Worker, 'id' | 'profile_id' | 'completed_count' | 'avg_rating' | 'created_at'>
): Promise<Worker> {
  const liveRepo = getLiveDataRepository();
  if (liveRepo) {
    await runLiveMutation(() => liveRepo.addWorker(actor, payload));
    return {} as Worker;
  }
  return mutateDb((draft) => {
    requireDepartmentScope(actor, payload.department_id);
    const worker: Worker = {
      ...payload,
      id: `wrk-${generateId().slice(0, 8)}`,
      profile_id: `usr-wrk-${generateId().slice(0, 6)}`,
      completed_count: 0,
      avg_rating: 0,
      created_at: new Date().toISOString(),
    };
    draft.workers.push(worker);
    const dept = draft.departments.find((d) => d.id === payload.department_id);
    if (dept) {
      dept.active_workers = draft.workers.filter((w) => w.department_id === dept.id).length;
    }
    pushAudit(
      draft,
      actor,
      'ADD_WORKER',
      'worker',
      worker.id,
      `Added worker ${worker.full_name} (${worker.designation}) to ${dept?.name || payload.department_id}.`
    );
    return worker;
  });
}

export async function updateWorkerStatus(
  actor: Profile,
  workerId: string,
  status: Worker['status']
) {
  const liveRepo = getLiveDataRepository();
  if (liveRepo) {
    await runLiveMutation(() => liveRepo.updateWorkerStatus(actor, workerId, status));
    return {} as Worker;
  }
  return mutateDb((draft) => {
    const w = draft.workers.find((i) => i.id === workerId);
    if (!w) throw new Error('Worker not found.');
    requireDepartmentScope(actor, w.department_id);
    w.status = status;
    pushAudit(
      draft,
      actor,
      'UPDATE_WORKER_STATUS',
      'worker',
      w.id,
      `Updated ${w.full_name} status to ${status}.`
    );
    return w;
  });
}

export async function dismissDuplicateFlag(actor: Profile, complaintId: string) {
  const liveRepo = getLiveDataRepository();
  if (liveRepo) {
    await runLiveMutation(() => liveRepo.dismissDuplicateFlag(actor, complaintId));
    return;
  }
  return mutateDb((draft) => {
    const c = draft.complaints.find((i) => i.id === complaintId);
    if (!c) return;
    requireDepartmentScope(actor, c.department_id);
    c.is_duplicate_flagged = false;
    pushAudit(
      draft,
      actor,
      'DISMISS_DUPLICATE',
      'complaint',
      c.id,
      `Marked ${c.complaint_number} as distinct issue.`
    );
  });
}
