import type { SupabaseClient } from '@supabase/supabase-js';
import { calculatePriority, detectDuplicates, verifyResolutionImages } from '@/services/aiEngine';
import type { Complaint, Profile } from '@/types/database';
import type { CreateComplaintInput, DataRepository, DataSnapshot } from './types';

const ALLOWED_IMAGE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const SIGNED_URL_TTL_SECONDS = 3600;

/** Convert dataURL to Blob and validate MIME type & 5 MB size limit strictly */
export function dataUrlToValidatedBlob(dataUrl: string): { blob: Blob; ext: string; mime: string; sizeBytes: number } {
  const match = dataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/s);
  if (!match) {
    throw new Error('Only JPG, PNG, and WebP images are permitted for upload.');
  }
  const mime = match[1];
  if (!ALLOWED_IMAGE_MIME.has(mime)) {
    throw new Error(`Unsupported image type: ${mime}`);
  }
  const cleaned = match[2].replace(/\s+/g, '');
  if (!cleaned || !/^[A-Za-z0-9+/]+={0,2}$/.test(cleaned)) {
    throw new Error('Invalid image encoding.');
  }
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  if (bytes.byteLength === 0) {
    throw new Error('Image file is empty.');
  }
  if (bytes.byteLength > MAX_UPLOAD_BYTES) {
    throw new Error('Image exceeds the 5 MB upload limit.');
  }
  const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
  return { blob: new Blob([bytes], { type: mime }), ext, mime, sizeBytes: bytes.byteLength };
}

export interface UploadedImageInfo {
  path: string;
  mimeType: string | null;
  fileSizeBytes: number | null;
}

/** Validate optional image metadata strictly before persisting into complaint_images */
export function validateComplaintImageMetadata(
  mimeType?: string | null,
  fileSizeBytes?: number | null
): { mime_type: string | null; file_size_bytes: number | null } {
  let validMime: string | null = null;
  if (mimeType !== undefined && mimeType !== null) {
    const normalized = mimeType.trim().toLowerCase();
    if (!ALLOWED_IMAGE_MIME.has(normalized)) {
      throw new Error('Only image/jpeg, image/png, and image/webp metadata are permitted.');
    }
    validMime = normalized;
  }

  let validSize: number | null = null;
  if (fileSizeBytes !== undefined && fileSizeBytes !== null) {
    if (!Number.isInteger(fileSizeBytes) || fileSizeBytes <= 0 || fileSizeBytes > MAX_UPLOAD_BYTES) {
      throw new Error('Image file size metadata must be between 1 byte and 5 MB.');
    }
    validSize = fileSizeBytes;
  }

  return { mime_type: validMime, file_size_bytes: validSize };
}

/**
 * Production Supabase Data Repository
 * • Uses private Storage buckets (`complaint-images`, `resolution-evidence`) with user-scoped prefixes + Signed URLs
 * • Uses server-side SECURITY DEFINER RPCs for atomic assignment, resolution review, and feedback/reopen
 * • Subscribes to Supabase Realtime (`postgres_changes`) on complaints & notifications
 * • Relies strictly on PostgreSQL RLS for authorization (never client-side trust!)
 */
export function createSupabaseDataAdapter(client: SupabaseClient): DataRepository {
  const signedCache = new Map<string, { url: string; expiresAt: number }>();

  async function resolveSignedUrl(bucket: 'complaint-images' | 'resolution-evidence', path?: string | null): Promise<string> {
    if (!path) return '';
    if (path.startsWith('http://') || path.startsWith('https://') || path.startsWith('/images/')) {
      return path;
    }
    const cacheKey = `${bucket}:${path}`;
    const hit = signedCache.get(cacheKey);
    if (hit && hit.expiresAt > Date.now() + 60_000) return hit.url;
    const { data, error } = await client.storage
      .from(bucket)
      .createSignedUrl(path, SIGNED_URL_TTL_SECONDS);
    if (error || !data?.signedUrl) return '';
    signedCache.set(cacheKey, {
      url: data.signedUrl,
      expiresAt: Date.now() + SIGNED_URL_TTL_SECONDS * 1000,
    });
    return data.signedUrl;
  }

  async function uploadImageToBucket(
    bucket: 'complaint-images' | 'resolution-evidence',
    userId: string,
    imageUrl: string
  ): Promise<UploadedImageInfo> {
    if (!imageUrl.startsWith('data:')) {
      return { path: imageUrl, mimeType: null, fileSizeBytes: null }; // Static asset path
    }
    const { blob, ext, mime, sizeBytes } = dataUrlToValidatedBlob(imageUrl);
    const filename = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const { error } = await client.storage
      .from(bucket)
      .upload(filename, blob, { contentType: mime, upsert: false });
    if (error) {
      throw new Error(`Storage upload failed: ${error.message}`);
    }
    return { path: filename, mimeType: mime, fileSizeBytes: sizeBytes };
  }

  function mapComplaintRow(row: Record<string, any>, signedImage: string, isPublicView = false): Complaint {
    return {
      id: String(row.id),
      complaint_number: String(row.complaint_number),
      citizen_id: String(row.citizen_id ?? ''),
      citizen_name: String(row.citizen_name_snapshot ?? (isPublicView ? 'Community Member' : 'Citizen')),
      title: String(row.title),
      category: row.category,
      description: String(row.description ?? row.ai_summary ?? ''),
      original_language: row.original_language || 'en',
      translated_description_en: row.translated_description_en ?? undefined,
      ai_summary: row.ai_summary ?? undefined,
      latitude: Number(row.latitude ?? row.approx_latitude ?? 17.44),
      longitude: Number(row.longitude ?? row.approx_longitude ?? 78.35),
      address: String(row.address ?? row.locality ?? ''),
      locality: String(row.locality),
      landmark: row.landmark ?? undefined,
      severity: row.severity,
      priority_score: Number(row.priority_score ?? 50),
      priority_level: row.priority_level || row.severity,
      priority_reason: String(row.priority_reason ?? ''),
      priority_factors: Array.isArray(row.priority_factors) ? row.priority_factors : [],
      priority_override_reason: row.priority_override_reason ?? null,
      priority_overridden_by: row.priority_override_by_name ?? null,
      status: row.status,
      rejection_reason: row.rejection_reason ?? null,
      department_id: row.department_id ?? null,
      assigned_worker_id: row.assigned_worker_id ?? null,
      deadline: row.deadline ?? null,
      confirmation_count: Number(row.confirmation_count ?? 0),
      affected_estimate: Number(row.affected_estimate ?? 10),
      ai_confidence: row.ai_confidence !== null && row.ai_confidence !== undefined ? Number(row.ai_confidence) : undefined,
      ai_provider: row.ai_provider || 'local_fallback',
      image_url: signedImage,
      is_demo: Boolean(row.is_demo ?? false),
      is_duplicate_flagged: Boolean(row.is_duplicate_flagged ?? false),
      duplicate_of_id: row.duplicate_of_id ?? null,
      created_at: String(row.created_at),
      updated_at: String(row.updated_at ?? row.created_at),
      resolved_at: row.resolved_at ?? null,
      previous_status_before_withdraw: row.previous_status_before_withdraw ?? null,
    };
  }

  return {
    async fetchSnapshot(actor: Profile): Promise<DataSnapshot> {
      const isStaff = actor.role === 'admin' || actor.role === 'department_manager';
      const [
        deptsRes,
        complaintsRes,
        publicViewRes,
        workersRes,
        historyRes,
        confirmationsRes,
        evidenceRes,
        reviewsRes,
        feedbackRes,
        notifsRes,
        commentsRes,
        alertsRes,
        auditsRes,
      ] = await Promise.all([
        client.from('departments').select('*').order('name'),
        client.from('complaints').select('*').order('created_at', { ascending: false }),
        actor.role === 'citizen'
          ? client.from('public_complaints_view').select('*').order('created_at', { ascending: false })
          : Promise.resolve({ data: [], error: null }),
        client.from('workers').select('*').order('created_at'),
        client.from('complaint_status_history').select('*').order('created_at'),
        client.from('community_confirmations').select('*').order('created_at', { ascending: false }),
        client.from('resolution_evidence').select('*').order('submitted_at', { ascending: false }),
        client.from('resolution_reviews').select('*').order('reviewed_at', { ascending: false }),
        client.from('complaint_feedback').select('*').order('created_at', { ascending: false }),
        client.from('notifications').select('*').eq('user_id', actor.id).order('created_at', { ascending: false }),
        client.from('complaint_comments').select('*').order('created_at'),
        client.from('civic_alerts').select('*').eq('active', true).order('created_at', { ascending: false }),
        isStaff
          ? client.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(50)
          : Promise.resolve({ data: [], error: null }),
      ]);

      if (complaintsRes.error) throw new Error(complaintsRes.error.message);
      if (deptsRes.error) throw new Error(deptsRes.error.message);

      // Merge own/scoped base rows with privacy-safe public view rows for citizen discovery
      const ownRows = complaintsRes.data ?? [];
      const ownIds = new Set(ownRows.map((r: any) => String(r.id)));
      const publicExtras = (publicViewRes.data ?? []).filter((r: any) => !ownIds.has(String(r.id)));

      const mappedOwn = await Promise.all(
        ownRows.map(async (r: any) =>
          mapComplaintRow(r, await resolveSignedUrl('complaint-images', r.primary_image_path), false)
        )
      );
      const mappedPublic = await Promise.all(
        publicExtras.map(async (r: any) =>
          mapComplaintRow(r, await resolveSignedUrl('complaint-images', r.primary_image_path), true)
        )
      );

      const evidence = await Promise.all(
        (evidenceRes.data ?? []).map(async (e: any) => ({
          id: String(e.id),
          complaint_id: String(e.complaint_id),
          worker_id: String(e.worker_id),
          worker_name: String(e.worker_name ?? 'Field Worker'),
          before_image_url: await resolveSignedUrl('complaint-images', e.before_image_path ?? e.before_image_url),
          after_image_url: await resolveSignedUrl('resolution-evidence', e.after_image_path ?? e.after_image_url),
          worker_notes: String(e.worker_notes ?? ''),
          ai_assessment_status: e.ai_assessment_status,
          ai_confidence: Number(e.ai_confidence ?? 0.5),
          ai_summary: String(e.ai_summary ?? ''),
          ai_checks: Array.isArray(e.ai_checks) ? e.ai_checks : [],
          ai_provider: e.ai_provider || 'local_fallback',
          review_status: e.review_status,
          submitted_at: String(e.submitted_at),
        }))
      );

      return {
        version: 1,
        departments: (deptsRes.data ?? []).map((d: any) => ({
          ...d,
          categories: d.categories || [],
          active_workers: Number(d.active_workers ?? 0),
        })),
        workers: (workersRes.data ?? []).map((w: any) => ({
          ...w,
          full_name: w.full_name ?? w.designation,
          email: w.email ?? '',
          completed_count: Number(w.completed_count ?? 0),
          avg_rating: Number(w.avg_rating ?? 0),
        })),
        complaints: [...mappedOwn, ...mappedPublic],
        statusHistory: (historyRes.data ?? []).map((h: any) => ({
          ...h,
          changed_by_name: h.changed_by_name ?? 'System',
          changed_by_role: h.changed_by_role ?? 'admin',
        })),
        assignments: [],
        confirmations: (confirmationsRes.data ?? []).map((cf: any) => ({
          ...cf,
          user_name: cf.user_name ?? 'Citizen',
        })),
        resolutionEvidence: evidence,
        resolutionReviews: (reviewsRes.data ?? []).map((r: any) => ({
          ...r,
          reviewer_name: r.reviewer_name ?? 'Authority Reviewer',
        })),
        feedback: (feedbackRes.data ?? []).map((f: any) => ({ ...f })),
        notifications: (notifsRes.data ?? []).map((n: any) => ({ ...n })),
        comments: (commentsRes.data ?? []).map((cm: any) => ({ ...cm })),
        auditLogs: (auditsRes.data ?? []).map((a: any) => ({ ...a })),
        alerts: (alertsRes.data ?? []).map((a: any) => ({ ...a })),
      };
    },

    async createComplaint(actor: Profile, input: CreateComplaintInput): Promise<Complaint> {
      const uploaded = await uploadImageToBucket('complaint-images', actor.id, input.image_url);
      const imageMeta = validateComplaintImageMetadata(uploaded.mimeType, uploaded.fileSizeBytes);
      const { data: existingData } = await client.from('public_complaints_view').select('*');
      const existing: Complaint[] = (existingData ?? []).map((r: any) => mapComplaintRow(r, '', true));
      const dupes = detectDuplicates({
        category: input.category,
        title: input.title,
        description: input.description,
        latitude: input.latitude,
        longitude: input.longitude,
        existingComplaints: existing,
      });

      const prio = calculatePriority({
        severity: input.severity,
        category: input.category,
        latitude: input.latitude,
        longitude: input.longitude,
        confirmationCount: 0,
        createdAt: new Date().toISOString(),
        recurrenceCount: dupes.length,
        affectedEstimate: input.affected_estimate ?? 40,
      });

      const { data: deptRow } = await client
        .from('departments')
        .select('id')
        .contains('categories', [input.category])
        .limit(1)
        .maybeSingle();

      // NOTE: Initial complaint_status_history rows ('submitted' + 'ai_analyzed') are created
      // atomically in PostgreSQL by trg_record_initial_complaint_status (Phase 3d migration)
      // to guarantee zero duplicate history entries and transactional consistency.
      const { data, error } = await client
        .from('complaints')
        .insert({
          citizen_id: actor.id,
          citizen_name_snapshot: actor.full_name,
          title: input.title.trim(),
          category: input.category,
          description: input.description.trim(),
          original_language: input.original_language,
          translated_description_en: input.translated_description_en || null,
          ai_summary: input.ai_summary || input.description.slice(0, 140),
          latitude: input.latitude,
          longitude: input.longitude,
          address: input.address.trim(),
          locality: input.locality.trim(),
          landmark: input.landmark?.trim() || null,
          severity: input.severity,
          priority_score: prio.score,
          priority_level: prio.level,
          priority_reason: prio.reason,
          priority_factors: prio.factors,
          status: 'ai_analyzed',
          department_id: deptRow?.id ?? null,
          affected_estimate: input.affected_estimate ?? 40,
          ai_confidence: input.ai_confidence ?? null,
          ai_provider: input.ai_provider,
          primary_image_path: uploaded.path,
          is_duplicate_flagged: dupes.length > 0 && dupes[0].matchScore >= 60,
          duplicate_of_id: dupes.length > 0 && dupes[0].matchScore >= 60 ? dupes[0].complaintId : null,
        })
        .select('*')
        .single();

      if (error || !data) throw new Error(error?.message || 'Failed to save complaint.');

      const { error: imgError } = await client.from('complaint_images').insert({
        complaint_id: data.id,
        image_url: uploaded.path,
        image_type: 'initial',
        mime_type: imageMeta.mime_type,
        file_size_bytes: imageMeta.file_size_bytes,
        uploaded_by: actor.id,
      });
      if (imgError) {
        console.warn('[CivicPulse] complaint_images metadata insert failed:', imgError.code || 'unknown');
      }

      const signed = await resolveSignedUrl('complaint-images', uploaded.path);
      return mapComplaintRow(data, signed, false);
    },

    async withdrawComplaint(actor: Profile, complaintId: string) {
      const { error } = await client
        .from('complaints')
        .update({ status: 'withdrawn' })
        .eq('id', complaintId)
        .eq('citizen_id', actor.id);
      if (error) throw new Error(error.message);
    },

    async restoreComplaint(_actor: Profile, complaintId: string) {
      const { error } = await client.rpc('restore_complaint_secure', {
        p_complaint_id: complaintId,
      });
      if (error) throw new Error(error.message);
    },

    async editComplaint(actor, complaintId, patch) {
      const { error } = await client
        .from('complaints')
        .update(patch)
        .eq('id', complaintId)
        .eq('citizen_id', actor.id);
      if (error) throw new Error(error.message);
    },

    async toggleConfirmation(actor, complaintId, note) {
      const { data: existing } = await client
        .from('community_confirmations')
        .select('id')
        .eq('complaint_id', complaintId)
        .eq('user_id', actor.id)
        .maybeSingle();

      if (existing) {
        await client.from('community_confirmations').delete().eq('id', existing.id);
      } else {
        const { error } = await client.from('community_confirmations').insert({
          complaint_id: complaintId,
          user_id: actor.id,
          note: note?.trim() || null,
        });
        if (error) throw new Error(error.message);
      }
      const { data: row } = await client
        .from('public_complaints_view')
        .select('confirmation_count')
        .eq('id', complaintId)
        .single();
      return { confirmed: !existing, count: Number(row?.confirmation_count ?? 0) };
    },

    async assignComplaint(_actor, complaintId, payload) {
      const { error } = await client.rpc('assign_complaint_secure', {
        p_complaint_id: complaintId,
        p_department_id: payload.departmentId,
        p_worker_id: payload.workerId || null,
        p_deadline: payload.deadline || null,
        p_notes: payload.notes || null,
        p_preserve_worker: payload.workerId === undefined,
      });
      if (error) throw new Error(error.message);
    },

    async bulkAssignComplaints(_actor, complaintIds, payload) {
      for (const id of Array.from(new Set(complaintIds))) {
        const { error } = await client.rpc('assign_complaint_secure', {
          p_complaint_id: id,
          p_department_id: payload.departmentId,
          p_notes: payload.notes || 'Bulk assignment',
          p_preserve_worker: true,
        });
        if (error) throw new Error(error.message);
      }
      return { updated: new Set(complaintIds).size };
    },

    async updateStatus(actor, complaintId, status, note) {
      const { error } = await client
        .from('complaints')
        .update({
          status,
          rejection_reason: status === 'rejected' ? note : null,
          resolved_at: status === 'resolved' ? new Date().toISOString() : null,
        })
        .eq('id', complaintId);
      if (error) throw new Error(error.message);
      await client.from('complaint_status_history').insert({
        complaint_id: complaintId,
        status,
        note,
        changed_by: actor.id,
      });
    },

    async overridePriority(actor, complaintId, newScore, reason) {
      const clamped = Math.max(1, Math.min(100, Math.round(newScore)));
      const level = clamped >= 80 ? 'critical' : clamped >= 60 ? 'high' : clamped >= 38 ? 'medium' : 'low';
      const { error } = await client
        .from('complaints')
        .update({
          priority_score: clamped,
          priority_level: level,
          priority_override_reason: reason.trim(),
          priority_overridden_by: actor.id,
          priority_override_by_name: actor.full_name,
        })
        .eq('id', complaintId);
      if (error) throw new Error(error.message);

      await client.from('audit_logs').insert({
        actor_id: actor.id,
        actor_name: actor.full_name,
        actor_role: actor.role,
        action: 'OVERRIDE_PRIORITY',
        entity_type: 'complaint',
        entity_id: complaintId,
        details: `Overrode priority score to ${clamped} (${level}): ${reason.trim()}`,
      });
    },

    async submitEvidence(actor, complaintId, afterImageUrl, workerNotes) {
      const { data: cmp } = await client
        .from('complaints')
        .select('category, description, primary_image_path, assigned_worker_id')
        .eq('id', complaintId)
        .single();
      if (!cmp) throw new Error('Complaint not found.');

      const { data: workerRow } = await client
        .from('workers')
        .select('id')
        .eq('profile_id', actor.id)
        .maybeSingle();
      const targetWorkerId = workerRow?.id || cmp.assigned_worker_id;
      if (!targetWorkerId) {
        throw new Error('A provisioned field worker record is required before submitting repair evidence.');
      }

      const uploadedAfter = await uploadImageToBucket('resolution-evidence', actor.id, afterImageUrl);
      const afterPath = uploadedAfter.path;
      const beforeSigned = await resolveSignedUrl('complaint-images', cmp.primary_image_path);
      const aiCheck = await verifyResolutionImages({
        beforeUrl: beforeSigned,
        afterUrl: afterImageUrl,
        category: cmp.category,
        description: cmp.description,
        workerNotes,
        language: actor.preferred_language || 'en',
      });

      const { error } = await client.from('resolution_evidence').insert({
        complaint_id: complaintId,
        worker_id: targetWorkerId,
        worker_name: actor.full_name,
        before_image_url: cmp.primary_image_path,
        before_image_path: cmp.primary_image_path,
        after_image_url: afterPath,
        after_image_path: afterPath,
        worker_notes: workerNotes.trim(),
        ai_assessment_status: aiCheck.assessmentStatus,
        ai_confidence: aiCheck.confidence,
        ai_summary: aiCheck.summary,
        ai_checks: aiCheck.checks,
        ai_provider: aiCheck.provider,
        review_status: 'pending',
      });
      if (error) throw new Error(error.message);
      await client.from('complaints').update({ status: 'resolution_submitted' }).eq('id', complaintId);
      await client.from('complaint_status_history').insert({
        complaint_id: complaintId,
        status: 'resolution_submitted',
        note: `After-repair evidence submitted by ${actor.full_name} (AI check: ${aiCheck.assessmentStatus.replace(/_/g, ' ')}, provider: ${aiCheck.provider}).`,
        changed_by: actor.id,
      });
    },

    async reviewEvidence(_actor, evidenceId, decision, comments) {
      const { error } = await client.rpc('review_resolution_secure', {
        p_evidence_id: evidenceId,
        p_decision: decision,
        p_comments: comments,
      });
      if (error) throw new Error(error.message);
    },

    async submitFeedback(actor, complaintId, payload) {
      const evidencePath = payload.evidenceImageUrl
        ? (await uploadImageToBucket('complaint-images', actor.id, payload.evidenceImageUrl)).path
        : null;
      const { error } = await client.rpc('submit_feedback_secure', {
        p_complaint_id: complaintId,
        p_rating: payload.rating,
        p_comment: payload.comment,
        p_issue_persists: payload.issuePersists,
        p_evidence_path: evidencePath,
      });
      if (error) throw new Error(error.message);
    },

    async addComment(actor, complaintId, content, isInternal = false) {
      const { error } = await client.from('complaint_comments').insert({
        complaint_id: complaintId,
        user_id: actor.id,
        user_name: actor.full_name,
        user_role: actor.role,
        content: content.trim(),
        is_internal: isInternal && (actor.role === 'admin' || actor.role === 'department_manager'),
      });
      if (error) throw new Error(error.message);
    },

    async markNotificationRead(userId, notificationId) {
      let query = client.from('notifications').update({ read: true }).eq('user_id', userId);
      if (notificationId) query = query.eq('id', notificationId);
      const { error } = await query;
      if (error) throw new Error(error.message);
    },

    async addWorker(_actor, payload) {
      if (!payload.profile_id) {
        throw new Error(
          'In live Supabase mode, field workers must first be created in Authentication → Users and linked via their profile UUID.'
        );
      }
      const { error } = await client.from('workers').insert({
        profile_id: payload.profile_id,
        department_id: payload.department_id,
        designation: payload.designation,
        zone: payload.zone,
        phone: payload.phone,
        status: payload.status,
      });
      if (error) throw new Error(error.message);
    },

    async updateWorkerStatus(_actor, workerId, status) {
      const { error } = await client.from('workers').update({ status }).eq('id', workerId);
      if (error) throw new Error(error.message);
    },

    async dismissDuplicateFlag(_actor, complaintId) {
      const { error } = await client
        .from('complaints')
        .update({ is_duplicate_flagged: false })
        .eq('id', complaintId);
      if (error) throw new Error(error.message);
    },

    subscribeRealtime(actor: Profile, onChange: () => void) {
      const channel = client
        .channel(`civicpulse-live-${actor.id}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'complaints' }, onChange)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'notifications',
            filter: `user_id=eq.${actor.id}`,
          },
          onChange
        )
        .subscribe();
      return () => {
        client.removeChannel(channel);
      };
    },
  };
}
