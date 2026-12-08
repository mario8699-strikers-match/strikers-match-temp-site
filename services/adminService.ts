import { supabase } from '@/lib/supabaseClient';
import type { Profile, FighterWithProfile, ManualFighterWithCreator, Event, Bout, ServiceResponse, PromoterFederationStatus } from '@/types';
import type { MatchWithContext } from '@/services/matchService';
import type { AdminEmailRecipient } from '@/lib/adminEmailRecipients';

export interface AdminStats {
  totalUsers: number;
  totalFighters: number;
  totalEvents: number;
  pendingVerifications: number;
  totalMatches: number;
  totalBouts: number;
}

export interface AdminPaginatedResult<T> {
  items: T[];
  total: number;
}

const ADMIN_LIST_LIMIT = 200;

export const adminService = {
  async getIncompleteFighterEmailRecipients(): Promise<ServiceResponse<AdminEmailRecipient[]>> {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) return { data: null, error: 'unauthorized' };

      const response = await fetch('/api/admin/emails/recipients', {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      const payload = await response.json().catch(() => ({})) as {
        recipients?: AdminEmailRecipient[];
        error?: string;
      };
      if (!response.ok || !payload.recipients) {
        return { data: null, error: payload.error ?? 'recipient_load_failed' };
      }
      return { data: payload.recipients, error: null };
    } catch {
      return { data: null, error: 'recipient_load_failed' };
    }
  },

  async getStats(): Promise<ServiceResponse<AdminStats>> {
    try {
      const [usersRes, fightersRes, eventsRes, pendingRes, matchesRes, boutsRes] = await Promise.all([
        supabase.from('profiles').select('id', { count: 'estimated', head: true }),
        supabase.from('fighters').select('id', { count: 'estimated', head: true }),
        supabase.from('events').select('id', { count: 'estimated', head: true }),
        supabase.from('fighters').select('id', { count: 'estimated', head: true }).eq('verified', false),
        supabase.from('matches').select('id', { count: 'estimated', head: true }),
        supabase.from('bouts').select('id', { count: 'estimated', head: true }),
      ]);

      return {
        data: {
          totalUsers: usersRes.count ?? 0,
          totalFighters: fightersRes.count ?? 0,
          totalEvents: eventsRes.count ?? 0,
          pendingVerifications: pendingRes.count ?? 0,
          totalMatches: matchesRes.count ?? 0,
          totalBouts: boutsRes.count ?? 0,
        },
        error: null,
      };
    } catch {
      return { data: null, error: 'An unexpected error occurred.' };
    }
  },

  async getAllUsers(): Promise<ServiceResponse<Profile[]>> {
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(ADMIN_LIST_LIMIT);

      if (error) return { data: null, error: error.message };
      return { data: data ?? [], error: null };
    } catch {
      return { data: null, error: 'An unexpected error occurred.' };
    }
  },

  async banUser(userId: string): Promise<ServiceResponse<null>> {
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ is_banned: true })
        .eq('id', userId);

      if (error) return { data: null, error: error.message };
      return { data: null, error: null };
    } catch {
      return { data: null, error: 'An unexpected error occurred.' };
    }
  },

  async unbanUser(userId: string): Promise<ServiceResponse<null>> {
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ is_banned: false })
        .eq('id', userId);

      if (error) return { data: null, error: error.message };
      return { data: null, error: null };
    } catch {
      return { data: null, error: 'An unexpected error occurred.' };
    }
  },

  async setFighterProfileCreator(
    profileId: string,
    enabled: boolean,
  ): Promise<ServiceResponse<null>> {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) return { data: null, error: 'unauthorized' };
      const response = await fetch('/api/admin/fighter-profile-creator', {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ profileId, enabled }),
      });
      const payload = await response.json().catch(() => ({})) as { updated?: boolean; error?: string };
      if (!response.ok || !payload.updated) {
        return { data: null, error: payload.error ?? 'role_update_failed' };
      }
      return { data: null, error: null };
    } catch {
      return { data: null, error: 'role_update_failed' };
    }
  },

  async deleteUser(userId: string): Promise<ServiceResponse<null>> {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) return { data: null, error: 'unauthorized' };

      const response = await fetch(`/api/admin/users/${encodeURIComponent(userId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      const payload = await response.json().catch(() => ({})) as {
        deleted?: boolean;
        error?: string;
      };
      if (!response.ok || !payload.deleted) {
        return { data: null, error: payload.error ?? 'user_delete_failed' };
      }
      return { data: null, error: null };
    } catch {
      return { data: null, error: 'user_delete_failed' };
    }
  },

  async getAllFighters(): Promise<ServiceResponse<FighterWithProfile[]>> {
    try {
      const { data, error } = await supabase
        .from('fighters')
        .select('*, profiles(full_name, email, city, phone, is_banned, country, country_code, instagram, preferred_language)')
        .order('created_at', { ascending: false })
        .limit(ADMIN_LIST_LIMIT);

      if (error) return { data: null, error: error.message };
      return { data: (data as FighterWithProfile[]) ?? [], error: null };
    } catch {
      return { data: null, error: 'An unexpected error occurred.' };
    }
  },

  async getFightersPage(
    page: number,
    pageSize: number,
  ): Promise<ServiceResponse<AdminPaginatedResult<FighterWithProfile>>> {
    try {
      const safePage = Math.max(1, Math.trunc(page));
      const safePageSize = Math.max(1, Math.min(100, Math.trunc(pageSize)));
      const from = (safePage - 1) * safePageSize;
      const to = from + safePageSize - 1;
      const { data, error, count } = await supabase
        .from('fighters')
        .select('*, profiles(full_name, email, city, phone, is_banned, country, country_code, instagram, preferred_language)', { count: 'exact' })
        .order('created_at', { ascending: false })
        .range(from, to);

      if (error) return { data: null, error: error.message };
      return {
        data: {
          items: (data as FighterWithProfile[]) ?? [],
          total: count ?? 0,
        },
        error: null,
      };
    } catch {
      return { data: null, error: 'An unexpected error occurred.' };
    }
  },

  async sendFighterProfileReminder(
    fighterId: string,
  ): Promise<ServiceResponse<{ sent: true; missingFields: string[] }>> {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) return { data: null, error: 'Inicia sesión para continuar.' };

      const response = await fetch('/api/admin/fighters/profile-reminder', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ fighterId }),
      });
      const payload = await response.json().catch(() => ({})) as {
        sent?: true;
        missingFields?: string[];
        error?: string;
      };
      if (!response.ok || !payload.sent) {
        return { data: null, error: payload.error ?? 'No se pudo enviar el recordatorio.' };
      }
      return {
        data: { sent: true, missingFields: payload.missingFields ?? [] },
        error: null,
      };
    } catch {
      return { data: null, error: 'No se pudo conectar con el servicio de correo.' };
    }
  },

  async sendManualFighterProfileReminder(
    manualFighterId: string,
  ): Promise<ServiceResponse<{ sent: true; missingFields: string[] }>> {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) return { data: null, error: 'Inicia sesión para continuar.' };

      const response = await fetch('/api/admin/fighters/profile-reminder', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ manualFighterId }),
      });
      const payload = await response.json().catch(() => ({})) as {
        sent?: true;
        missingFields?: string[];
        error?: string;
      };
      if (!response.ok || !payload.sent) {
        return { data: null, error: payload.error ?? 'No se pudo enviar el recordatorio.' };
      }
      return {
        data: { sent: true, missingFields: payload.missingFields ?? [] },
        error: null,
      };
    } catch {
      return { data: null, error: 'No se pudo conectar con el servicio de correo.' };
    }
  },

  async verifyFighter(fighterId: string): Promise<ServiceResponse<null>> {
    try {
      const { error } = await supabase
        .from('fighters')
        .update({ verified: true })
        .eq('id', fighterId);

      if (error) return { data: null, error: error.message };
      return { data: null, error: null };
    } catch {
      return { data: null, error: 'An unexpected error occurred.' };
    }
  },

  async unverifyFighter(fighterId: string): Promise<ServiceResponse<null>> {
    try {
      const { error } = await supabase
        .from('fighters')
        .update({ verified: false })
        .eq('id', fighterId);

      if (error) return { data: null, error: error.message };
      return { data: null, error: null };
    } catch {
      return { data: null, error: 'An unexpected error occurred.' };
    }
  },

  async hideFighter(fighterId: string): Promise<ServiceResponse<null>> {
    try {
      const { error } = await supabase
        .from('fighters')
        .update({ is_hidden: true })
        .eq('id', fighterId);

      if (error) return { data: null, error: error.message };
      return { data: null, error: null };
    } catch {
      return { data: null, error: 'An unexpected error occurred.' };
    }
  },

  async unhideFighter(fighterId: string): Promise<ServiceResponse<null>> {
    try {
      const { error } = await supabase
        .from('fighters')
        .update({ is_hidden: false })
        .eq('id', fighterId);

      if (error) return { data: null, error: error.message };
      return { data: null, error: null };
    } catch {
      return { data: null, error: 'An unexpected error occurred.' };
    }
  },

  async setManualFighterVisibility(
    manualFighterId: string,
    isPublic: boolean,
  ): Promise<ServiceResponse<null>> {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) return { data: null, error: 'unauthorized' };

      const response = await fetch('/api/admin/fighters/visibility', {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ manualFighterId, isPublic }),
      });
      const payload = await response.json().catch(() => ({})) as {
        updated?: boolean;
        error?: string;
      };
      if (!response.ok || !payload.updated) {
        console.error('[adminService.setManualFighterVisibility]', {
          status: response.status,
          error: payload.error,
        });
        return { data: null, error: payload.error ?? 'visibility_update_failed' };
      }
      return { data: null, error: null };
    } catch {
      return { data: null, error: 'visibility_update_failed' };
    }
  },

  async getProfilesByRole(role: string): Promise<ServiceResponse<Profile[]>> {
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('role', role)
        .order('full_name', { ascending: true })
        .limit(ADMIN_LIST_LIMIT);

      if (error) return { data: null, error: error.message };
      return { data: data ?? [], error: null };
    } catch {
      return { data: null, error: 'An unexpected error occurred.' };
    }
  },

  async updatePromoterFederationStatus(
    promoterId: string,
    status: PromoterFederationStatus
  ): Promise<ServiceResponse<Profile>> {
    try {
      const { data, error } = await supabase.rpc('admin_update_promoter_federation_status', {
        target_profile_id: promoterId,
        new_status: status,
      });

      if (error) return { data: null, error: error.message };
      return { data: data as Profile, error: null };
    } catch {
      return { data: null, error: 'An unexpected error occurred.' };
    }
  },

  async getAllManualFighters(): Promise<ServiceResponse<ManualFighterWithCreator[]>> {
    try {
      const { data, error } = await supabase
        .from('manual_fighters')
        .select('*, profiles:manager_id(full_name, email, role, preferred_language, is_banned)')
        .order('created_at', { ascending: false })
        .limit(ADMIN_LIST_LIMIT);

      if (error) return { data: null, error: error.message };
      return { data: (data as ManualFighterWithCreator[]) ?? [], error: null };
    } catch {
      return { data: null, error: 'An unexpected error occurred.' };
    }
  },

  async getManualFightersPage(
    page: number,
    pageSize: number,
  ): Promise<ServiceResponse<AdminPaginatedResult<ManualFighterWithCreator>>> {
    try {
      const safePage = Math.max(1, Math.trunc(page));
      const safePageSize = Math.max(1, Math.min(100, Math.trunc(pageSize)));
      const from = (safePage - 1) * safePageSize;
      const to = from + safePageSize - 1;
      const { data, error, count } = await supabase
        .from('manual_fighters')
        .select('*, profiles:manager_id(full_name, email, role, preferred_language, is_banned)', { count: 'exact' })
        .order('created_at', { ascending: false })
        .range(from, to);

      if (error) return { data: null, error: error.message };
      return {
        data: {
          items: (data as ManualFighterWithCreator[]) ?? [],
          total: count ?? 0,
        },
        error: null,
      };
    } catch {
      return { data: null, error: 'An unexpected error occurred.' };
    }
  },

  async getAllEvents(): Promise<ServiceResponse<(Event & { profiles: { full_name: string } })[]>> {
    try {
      const { data, error } = await supabase
        .from('events')
        .select('*, profiles!events_promoter_id_fkey(full_name)')
        .order('event_date', { ascending: false })
        .limit(ADMIN_LIST_LIMIT);

      if (error) return { data: null, error: error.message };
      return { data: data ?? [], error: null };
    } catch {
      return { data: null, error: 'An unexpected error occurred.' };
    }
  },

  async getAllMatches(): Promise<ServiceResponse<MatchWithContext[]>> {
    try {
      const { data, error } = await supabase
        .from('matches')
        .select(`
          id, event_id, fighter_a_id, fighter_b_id, fighter_a_registration_id, fighter_b_registration_id, fighter_a_status, fighter_b_status,
          match_status, compatibility_score, created_at,
          events:event_id ( id, slug, event_name, event_date, city ),
          fighter_a:fighter_a_id ( id, weight_class, profiles ( full_name, city ) ),
          fighter_b:fighter_b_id ( id, weight_class, profiles ( full_name, city ) ),
          fighter_a_registration:fighter_a_registration_id ( id, display_name, registered_weight_class, city ),
          fighter_b_registration:fighter_b_registration_id ( id, display_name, registered_weight_class, city )
        `)
        .order('created_at', { ascending: false })
        .limit(ADMIN_LIST_LIMIT);
      if (error) return { data: null, error: error.message };
      return { data: (data ?? []) as unknown as MatchWithContext[], error: null };
    } catch {
      return { data: null, error: 'An unexpected error occurred.' };
    }
  },

  async getAllBouts(): Promise<ServiceResponse<(Bout & { events?: { id: string; slug?: string | null; event_name: string } | null; event_mats?: { name: string; mat_number: number } | null })[]>> {
    try {
      const { data, error } = await supabase
        .from('bouts')
        .select(`
          id, event_id, match_id, division_id, fighter_a_registration_id, fighter_b_registration_id,
          fighter_a_id, fighter_b_id, fighter_a_snapshot, fighter_b_snapshot, discipline, ruleset,
          bout_format, weight_class, age_class, belt_level, experience_level, mat_id, bout_number,
          mat_order, scheduled_time, status, winner_id, result, method, elapsed_seconds, notes,
          cancellation_reason, replacement_notes, approved_by, approved_at, completed_at, created_at, updated_at,
          events:event_id(id, slug, event_name),
          event_mats:mat_id(name, mat_number)
        `)
        .order('created_at', { ascending: false })
        .limit(ADMIN_LIST_LIMIT);
      if (error) return { data: null, error: error.message };
      return {
        data: (data ?? []) as unknown as (Bout & {
          events?: { id: string; slug?: string | null; event_name: string } | null;
          event_mats?: { name: string; mat_number: number } | null;
        })[],
        error: null,
      };
    } catch {
      return { data: null, error: 'An unexpected error occurred.' };
    }
  },

  /** System health check (admin only). */
  async getHealthChecks(): Promise<ServiceResponse<{ orphan_fighters: number; checked_at: string }>> {
    try {
      const { data, error } = await supabase.rpc('admin_health_checks');
      if (error) return { data: null, error: error.message };
      return { data: data as { orphan_fighters: number; checked_at: string }, error: null };
    } catch {
      return { data: null, error: 'An unexpected error occurred.' };
    }
  },

  /** Create missing fighters rows for orphan fighter profiles. Returns number inserted. */
  async healOrphanFighters(): Promise<ServiceResponse<number>> {
    try {
      const { data, error } = await supabase.rpc('admin_heal_orphan_fighters');
      if (error) return { data: null, error: error.message };
      return { data: (data as number) ?? 0, error: null };
    } catch {
      return { data: null, error: 'An unexpected error occurred.' };
    }
  },
};
