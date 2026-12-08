import { NextRequest, NextResponse } from 'next/server';
import { authenticateServerRequest, createAdminSupabase } from '@/lib/serverAuth';

type RouteContext = {
  params: Promise<{ id: string }>;
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function DELETE(request: NextRequest, context: RouteContext) {
  const auth = await authenticateServerRequest(request);
  if (auth instanceof NextResponse) return auth;
  if (auth.role !== 'admin') {
    return NextResponse.json({ error: 'admin_required' }, { status: 403 });
  }

  const { id: targetUserId } = await context.params;
  if (!UUID_PATTERN.test(targetUserId)) {
    return NextResponse.json({ error: 'invalid_user_id' }, { status: 400 });
  }
  if (targetUserId === auth.userId) {
    return NextResponse.json({ error: 'cannot_delete_self' }, { status: 409 });
  }

  const admin = createAdminSupabase();
  const { data: target, error: targetError } = await admin
    .from('profiles')
    .select('id,email,role')
    .eq('id', targetUserId)
    .maybeSingle();

  if (targetError) {
    console.error('[ADMIN/USERS/DELETE] Could not load target profile:', targetError);
    return NextResponse.json({ error: 'user_lookup_failed' }, { status: 500 });
  }
  if (!target) {
    return NextResponse.json({ error: 'user_not_found' }, { status: 404 });
  }

  if (target.role === 'admin') {
    const { count, error: countError } = await admin
      .from('profiles')
      .select('id', { count: 'exact', head: true })
      .eq('role', 'admin');
    if (countError) {
      console.error('[ADMIN/USERS/DELETE] Could not count administrators:', countError);
      return NextResponse.json({ error: 'admin_count_failed' }, { status: 500 });
    }
    if ((count ?? 0) <= 1) {
      return NextResponse.json({ error: 'cannot_delete_last_admin' }, { status: 409 });
    }
  }

  const { error: deleteError } = await admin.auth.admin.deleteUser(targetUserId);
  if (deleteError) {
    console.error('[ADMIN/USERS/DELETE] Supabase Auth deletion failed:', deleteError);
    const dependencyConflict = /foreign key|violates|constraint|referenced/i.test(deleteError.message);
    return NextResponse.json(
      { error: dependencyConflict ? 'user_has_protected_records' : 'user_delete_failed' },
      { status: dependencyConflict ? 409 : 500 },
    );
  }

  console.info('[ADMIN/USERS/DELETE] User removed', {
    actorUserId: auth.userId,
    targetUserId,
    targetRole: target.role,
  });
  return NextResponse.json({ deleted: true });
}
