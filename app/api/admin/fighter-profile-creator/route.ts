import { NextRequest, NextResponse } from 'next/server';
import { authenticateServerRequest } from '@/lib/serverAuth';

export async function PATCH(request: NextRequest) {
  try {
    const auth = await authenticateServerRequest(request);
    if (auth instanceof NextResponse) return auth;
    if (auth.role !== 'admin') {
      return NextResponse.json({ error: 'admin_required' }, { status: 403 });
    }

    const body = await request.json().catch(() => ({})) as {
      profileId?: string;
      enabled?: boolean;
    };
    const profileId = body.profileId?.trim();
    if (!profileId || !/^[0-9a-f-]{36}$/i.test(profileId) || typeof body.enabled !== 'boolean') {
      return NextResponse.json({ error: 'invalid_request' }, { status: 400 });
    }
    if (profileId === auth.userId) {
      return NextResponse.json({ error: 'cannot_change_own_admin_role' }, { status: 409 });
    }

    const { error } = await auth.supabase.rpc('set_fighter_profile_creator', {
      target_profile_id: profileId,
      enabled: body.enabled,
    });
    if (error) {
      const message = error.message || 'role_update_failed';
      const status = /already_exists|must_be_spectator|not_fighter_profile_creator/i.test(message) ? 409 : 500;
      return NextResponse.json({ error: message }, { status });
    }

    return NextResponse.json({ updated: true });
  } catch (error) {
    console.error('[admin/fighter-profile-creator]', error);
    return NextResponse.json({ error: 'role_update_failed' }, { status: 500 });
  }
}
