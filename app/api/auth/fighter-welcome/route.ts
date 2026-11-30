import { NextRequest, NextResponse } from 'next/server';
import { buildFighterWelcomeEmail } from '@/lib/fighterWelcomeEmail';
import { createAdminSupabase, requestAppUrl } from '@/lib/serverAuth';
import { fighterPublicPath } from '@/lib/publicUrls';

export const runtime = 'nodejs';

const PROFILE_RETRY_DELAYS_MS = [0, 200, 500, 1000];

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({})) as { userId?: string; language?: string };
    const userId = body.userId?.trim();
    if (!userId || !/^[0-9a-f-]{36}$/i.test(userId)) {
      return NextResponse.json({ error: 'Invalid registration.' }, { status: 400 });
    }

    const admin = createAdminSupabase();
    const { data: authData, error: authError } = await admin.auth.admin.getUserById(userId);
    const authUser = authData.user;
    if (authError || !authUser?.email) {
      return NextResponse.json({ error: 'Registration not found.' }, { status: 404 });
    }

    const createdAt = new Date(authUser.created_at).getTime();
    if (!Number.isFinite(createdAt) || Date.now() - createdAt > 15 * 60 * 1000) {
      return NextResponse.json({ error: 'Welcome email window expired.' }, { status: 409 });
    }

    let profile: { full_name: string; role: string } | null = null;
    let fighter: { id: string; slug: string } | null = null;
    for (const delay of PROFILE_RETRY_DELAYS_MS) {
      if (delay) await wait(delay);
      const [{ data: profileData }, { data: fighterData }] = await Promise.all([
        admin.from('profiles').select('full_name,role').eq('id', userId).maybeSingle(),
        admin.from('fighters').select('id,slug').eq('profile_id', userId).maybeSingle(),
      ]);
      profile = profileData;
      fighter = fighterData;
      if (profile && fighter) break;
    }

    if (!profile || profile.role !== 'fighter' || !fighter) {
      return NextResponse.json({ error: 'Fighter profile not ready.' }, { status: 409 });
    }

    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: 'Email service is unavailable.' }, { status: 503 });
    }

    const appUrl = requestAppUrl(request);
    const email = buildFighterWelcomeEmail({
      fullName: profile.full_name,
      language: body.language,
      editProfileUrl: `${appUrl}/fighter/profile`,
      publicProfileUrl: `${appUrl}${fighterPublicPath(fighter)}`,
    });

    const resendResponse = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': `fighter-welcome-${userId}`,
      },
      body: JSON.stringify({
        from: process.env.RESEND_FROM_EMAIL ?? 'Strikers Match <noreply@strikersmatch.com>',
        to: [authUser.email],
        subject: email.subject,
        html: email.html,
        text: email.text,
        ...(process.env.RESEND_REPLY_TO ? { reply_to: process.env.RESEND_REPLY_TO } : {}),
      }),
    });
    const payload = await resendResponse.json().catch(() => ({})) as { id?: string; message?: string };
    if (!resendResponse.ok || !payload.id) {
      console.error('[fighter-welcome] Resend rejected request', {
        status: resendResponse.status,
        message: payload.message,
      });
      return NextResponse.json({ error: 'Welcome email could not be sent.' }, { status: 502 });
    }

    return NextResponse.json({ sent: true });
  } catch (error) {
    console.error('[fighter-welcome]', error);
    return NextResponse.json({ error: 'Welcome email could not be sent.' }, { status: 500 });
  }
}
