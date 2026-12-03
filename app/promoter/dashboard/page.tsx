'use client';

import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Link from 'next/link';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { ManualFighterManager } from '@/components/ManualFighterManager';
import { EligibilityStatus } from '@/components/EligibilityStatus';
import { OrganizerPaymentsPanel } from '@/components/OrganizerPaymentsPanel';
import { PromoterTeamPanel } from '@/components/PromoterTeamPanel';
import { authService } from '@/services/authService';
import { eventService } from '@/services/eventService';
import { getEventRegistrations, confirmPayment } from '@/services/registrationService';
import type { Event, EventApplication, Profile } from '@/types';
import type { RegistrationWithFighter } from '@/types';
import { formatLocalizedDate } from '@/lib/locale';
import { eventPublicPath } from '@/lib/publicUrls';
import { canCreateEvent } from '@/lib/eventPermissions';
import {
  ensureMyPromoterOrganization,
  getMyPromoterOrganizations,
  organizationHasPermission,
} from '@/services/promoterTeamService';
import type { PromoterOrganizationContext } from '@/types';

const STATUS_COLORS: Record<Event['status'], string> = {
  draft:     'bg-zinc-100 text-zinc-600',
  published: 'bg-emerald-50 text-emerald-700',
  cancelled: 'bg-red-50 text-red-700',
  completed: 'bg-blue-50 text-blue-700',
};

const APP_STATUS_CLASSES: Record<string, string> = {
  pending: 'bg-amber-50 text-amber-700',
  accepted: 'bg-emerald-50 text-emerald-700',
  declined: 'bg-red-50 text-red-700',
  withdrawn: 'bg-zinc-100 text-zinc-500',
};

type ApplicationWithFighter = EventApplication & {
  fighters: {
    profiles: { full_name: string; city: string | null };
    exact_weight: number | null;
    disciplines: string[];
    photo_url: string | null;
  };
};

export default function PromoterDashboardPage() {
  const { t, i18n } = useTranslation('promoters');
  const [profile, setProfile] = useState<Profile | null | undefined>(undefined);
  const [events, setEvents] = useState<Event[]>([]);
  const [loading, setLoading] = useState(true);
  const [pendingCounts, setPendingCounts] = useState<Record<string, number>>({});
  const [organizations, setOrganizations] = useState<PromoterOrganizationContext[]>([]);
  const [activeOrganizationId, setActiveOrganizationId] = useState<string | null>(null);

  // Selected event for applications panel
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [applications, setApplications] = useState<ApplicationWithFighter[]>([]);
  const [appsLoading, setAppsLoading] = useState(false);
  const [updatingApp, setUpdatingApp] = useState<string | null>(null);

  // Event registrations (payment tracking)
  const [selectedRegEventId, setSelectedRegEventId] = useState<string | null>(null);
  const [registrations, setRegistrations] = useState<RegistrationWithFighter[]>([]);
  const [regsLoading, setRegsLoading] = useState(false);
  const [confirmingReg, setConfirmingReg] = useState<string | null>(null);

  useEffect(() => {
    authService.getSession().then(async ({ data }) => {
      const p = data?.profile ?? null;
      setProfile(p);
      if (!p) { window.location.href = '/login'; return; }
      if (canCreateEvent(p.role)) await ensureMyPromoterOrganization();
      const contextsResult = await getMyPromoterOrganizations();
      const contexts = contextsResult.data ?? [];
      if (contexts.length === 0) { window.location.href = '/'; return; }
      setOrganizations(contexts);
      setActiveOrganizationId((current) => (
        current && contexts.some((organization) => organization.organization_id === current)
          ? current
          : (contexts.find((organization) => organization.owner_id === p.id) ?? contexts[0]).organization_id
      ));
    });
  }, []);

  const activeOrganization = organizations.find((organization) => (
    organization.organization_id === activeOrganizationId
  )) ?? null;

  useEffect(() => {
    if (!activeOrganization) return;
    let active = true;
    const load = async () => {
      if (organizationHasPermission(activeOrganization, 'manage_event')) {
        await eventService.autoCompletePastEvents();
      }
      const [{ data: evs }, counts] = await Promise.all([
        eventService.getByPromoter(activeOrganization.owner_id),
        eventService.getApplicationCountsForPromoter(activeOrganization.owner_id),
      ]);
      if (!active) return;
      setEvents(evs ?? []);
      setPendingCounts(counts);
      setSelectedEventId(null);
      setSelectedRegEventId(null);
      setLoading(false);
    };
    void load();
    return () => { active = false; };
  }, [activeOrganization]);

  const loadApplications = async (eventId: string) => {
    if (selectedEventId === eventId) { setSelectedEventId(null); return; }
    setSelectedEventId(eventId);
    setAppsLoading(true);
    const { data } = await eventService.getApplicationsForEvent(eventId);
    setApplications((data ?? []) as ApplicationWithFighter[]);
    setAppsLoading(false);
  };

  const handleAppStatus = async (appId: string, status: 'accepted' | 'declined') => {
    setUpdatingApp(appId);
    await eventService.updateApplicationStatus(appId, status);
    setApplications((prev) => prev.map((a) => a.id === appId ? { ...a, status } : a));
    // Update pending count
    if (selectedEventId) {
      setPendingCounts((prev) => ({
        ...prev,
        [selectedEventId]: Math.max(0, (prev[selectedEventId] ?? 1) - 1),
      }));
    }
    setUpdatingApp(null);
  };

  const loadRegistrations = async (eventId: string) => {
    if (selectedRegEventId === eventId) { setSelectedRegEventId(null); return; }
    setSelectedRegEventId(eventId);
    setRegsLoading(true);
    const { data } = await getEventRegistrations(eventId);
    setRegistrations(data ?? []);
    setRegsLoading(false);
  };

  const handleConfirmPayment = async (regId: string) => {
    setConfirmingReg(regId);
    const { data } = await confirmPayment(regId);
    if (data) {
      setRegistrations((prev) => prev.map((r) => r.id === regId ? { ...r, ...data } : r));
    }
    setConfirmingReg(null);
  };

  const formatDate = (dateStr: string | null) => {
    if (!dateStr) return t('promoters.dashboard.noDate');
    const [year, month, day] = dateStr.split('-').map(Number);
    return formatLocalizedDate(new Date(year, month - 1, day), i18n.resolvedLanguage, { day: 'numeric', month: 'short', year: 'numeric' });
  };

  if (!profile || !activeOrganization) return <div className="min-h-screen bg-white flex items-center justify-center"><p className="text-sm" style={{ color: '#9A9A9A' }}>...</p></div>;

  const canManageTeam = organizationHasPermission(activeOrganization, 'manage_team');
  const canCreateOrganizationEvent = organizationHasPermission(activeOrganization, 'create_event');
  const canManageEvents = organizationHasPermission(activeOrganization, 'manage_event');
  const canMatchmake = organizationHasPermission(activeOrganization, 'matchmaking');
  const canViewPrivate = organizationHasPermission(activeOrganization, 'view_private');
  const canManageFinance = organizationHasPermission(activeOrganization, 'finance');
  const canManageStripe = organizationHasPermission(activeOrganization, 'manage_stripe');
  const ownsActiveOrganization = activeOrganization.owner_id === profile.id;

  const publishedEvents = events.filter((e) => e.status === 'published');
  const draftEvents = events.filter((e) => e.status !== 'published' && e.status !== 'completed');
  const totalPending = Object.values(pendingCounts).reduce((a, b) => a + b, 0);

  return (
    <div className="min-h-screen bg-white flex flex-col">
      <Navbar activePage={null} />
      <main className="flex-1 max-w-5xl mx-auto px-4 sm:px-6 py-10 w-full">

        {/* Header */}
        <div className="mb-8 flex items-start justify-between gap-4 flex-wrap">
          <div>
            <p className="text-xs font-bold tracking-widest uppercase mb-1" style={{ color: '#C0001E' }}>{t('promoters.dashboard.title')}</p>
            <h1 className="text-3xl font-black uppercase" style={{ letterSpacing: '-1px' }}>{activeOrganization.organization_name}</h1>
            <p className="text-sm mt-1" style={{ color: '#5A5A5A' }}>
              {t(`promoters.team.roles.${activeOrganization.team_role}.label`)}
            </p>
          </div>
          <div className="flex flex-col items-stretch gap-2 sm:items-end">
            {organizations.length > 1 && (
              <select
                value={activeOrganization.organization_id}
                onChange={(event) => {
                  setLoading(true);
                  setActiveOrganizationId(event.target.value);
                }}
                className="min-h-11 border border-zinc-300 bg-white px-3 py-2 text-sm font-semibold text-zinc-800"
                aria-label={t('promoters.team.eyebrow')}
              >
                {organizations.map((organization) => (
                  <option key={organization.organization_id} value={organization.organization_id}>
                    {organization.organization_name}
                  </option>
                ))}
              </select>
            )}
            {canCreateOrganizationEvent && (
              <Link href={`/events/create?organizer=${activeOrganization.owner_id}`}
                className="px-5 py-2.5 text-xs font-bold tracking-widest uppercase text-white transition-colors flex-shrink-0"
                style={{ background: '#C0001E' }}
                onMouseOver={(e) => (e.currentTarget.style.background = '#9A0018')}
                onMouseOut={(e) => (e.currentTarget.style.background = '#C0001E')}>
                + {t('promoters.dashboard.newEvent')}
              </Link>
            )}
          </div>
        </div>

        {/* Posting note */}
        <div className="mb-8 -mt-4 flex items-center gap-2 text-xs text-emerald-700">
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
          </svg>
          <span className="font-semibold">{t('promoters.dashboard.description')}</span>
        </div>

        {canManageFinance && (
          <OrganizerPaymentsPanel
            organizerId={activeOrganization.owner_id}
            canManageStripe={canManageStripe}
            canRefund
          />
        )}

        {/* Stats row */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-10">
          {[
            { label: t('promoters.dashboard.publishedEvents'), value: publishedEvents.length },
            { label: t('promoters.dashboard.drafts'), value: draftEvents.length },
            { label: t('promoters.dashboard.pendingApplications'), value: totalPending },
          ].map(({ label, value }) => (
            <div key={label} className="border border-zinc-100 p-5 text-center">
              <p className="text-3xl font-black" style={{ fontFamily: 'var(--font-barlow-condensed)', letterSpacing: '-1px' }}>{value}</p>
              <p className="text-xs font-bold tracking-widest uppercase mt-1" style={{ color: '#5A5A5A' }}>{label}</p>
            </div>
          ))}
        </div>

        {canManageTeam && <PromoterTeamPanel organization={activeOrganization} />}

        {/* Events list */}
        <div className="mb-2 flex items-center justify-between">
          <p className="text-xs font-bold tracking-widest uppercase" style={{ color: '#C0001E' }}>
            {t('promoters.dashboard.myEvents', { count: events.length })}
          </p>
        </div>

        {loading ? (
          <p className="text-sm text-zinc-400 py-8">{t('promoters.dashboard.loading')}</p>
        ) : events.length === 0 ? (
          <div className="border border-dashed border-zinc-200 py-16 text-center">
            <p className="text-sm text-zinc-400 mb-2">{t('promoters.dashboard.noEvents')}</p>
            {canCreateOrganizationEvent && (
              <>
                <p className="text-xs text-emerald-700 font-semibold mb-4">{t('promoters.dashboard.noEventsHint')}</p>
                <Link href={`/events/create?organizer=${activeOrganization.owner_id}`} className="text-xs font-bold tracking-widest uppercase text-white px-5 py-2.5 transition-colors"
                  style={{ background: '#C0001E' }}>
                  {t('promoters.dashboard.createFirstEvent')}
                </Link>
              </>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {events.map((ev) => {
              const pending = pendingCounts[ev.id] ?? 0;
              const isOpen = selectedEventId === ev.id;

              return (
                <div key={ev.id} className="border border-zinc-200">
                  {/* Event row */}
                  <div className="flex items-start gap-4 p-4 sm:p-5">
                    {/* Flyer thumbnail */}
                    <div className="flex-shrink-0 w-12 h-12 bg-zinc-100 overflow-hidden">
                      {ev.flyer_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={ev.flyer_url} alt="" className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center">
                          <svg className="w-5 h-5 text-zinc-300" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                          </svg>
                        </div>
                      )}
                    </div>

                    {/* Info */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start gap-2 flex-wrap mb-1">
                        <p className="text-sm font-bold text-zinc-900">{ev.event_name}</p>
                        <span className={`text-xs font-medium px-2 py-0.5 flex-shrink-0 ${STATUS_COLORS[ev.status]}`}>
                          {ev.status}
                        </span>
                        {pending > 0 && (
                          <span className="text-xs font-bold px-2 py-0.5 bg-[#C0001E] text-white flex-shrink-0">
                            {t('promoters.dashboard.pendingCount', { count: pending })}
                          </span>
                        )}
                      </div>
                      <p className="text-xs" style={{ color: '#5A5A5A' }}>
                        {formatDate(ev.event_date)}{ev.city ? ` · ${ev.city}` : ''}
                      </p>
                      {(ev.disciplines_needed ?? []).length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-1.5">
                          {(ev.disciplines_needed ?? []).map((d) => (
                            <span key={d} className="text-xs font-bold px-2 py-0.5 uppercase tracking-wide bg-zinc-900 text-white">{d}</span>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-2 flex-shrink-0 flex-wrap">
                      {canMatchmake && (
                        <Link href={`/events/${ev.id}/manage/matchmaking`}
                          className="bg-[#C0001E] px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-white transition-colors hover:bg-[#9A0018]">
                          {t('promoters.dashboard.fightersMatchmaking')}
                        </Link>
                      )}
                      <a href={eventPublicPath(ev)}
                        className="text-xs font-medium text-zinc-500 border border-zinc-200 px-3 py-1.5 hover:bg-zinc-50 transition-colors">
                        {canManageEvents ? t('promoters.dashboard.edit') : t('promoters.viewEvents')}
                      </a>
                      {canViewPrivate && (
                        <button onClick={() => loadApplications(ev.id)}
                          className={`text-xs font-bold tracking-wide uppercase px-3 py-1.5 border transition-colors ${
                            isOpen ? 'bg-zinc-900 text-white border-zinc-900' : 'text-zinc-700 border-zinc-300 hover:bg-zinc-50'
                          }`}>
                          {t('promoters.dashboard.applications')}
                        </button>
                      )}
                      {canManageFinance && (
                        <button onClick={() => loadRegistrations(ev.id)}
                          className={`text-xs font-bold tracking-wide uppercase px-3 py-1.5 border transition-colors ${
                            selectedRegEventId === ev.id ? 'bg-zinc-900 text-white border-zinc-900' : 'text-zinc-700 border-zinc-300 hover:bg-zinc-50'
                          }`}>
                          {t('promoters.dashboard.registrationPayments')}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Applications panel */}
                  {isOpen && (
                    <div className="border-t border-zinc-100 bg-zinc-50 px-4 sm:px-5 py-4">
                      <p className="text-xs font-bold tracking-widest uppercase mb-3" style={{ color: '#5A5A5A' }}>
                        {t('promoters.dashboard.eventApplications')}
                      </p>
                      {appsLoading ? (
                        <p className="text-sm text-zinc-400">{t('promoters.dashboard.loading')}</p>
                      ) : applications.length === 0 ? (
                        <p className="text-sm text-zinc-400">{t('promoters.dashboard.noApplications')}</p>
                      ) : (
                        <div className="space-y-3">
                          {applications.map((app) => {
                            const statusClass = APP_STATUS_CLASSES[app.status] ?? 'bg-zinc-100 text-zinc-500';
                            const f = app.fighters;
                            return (
                              <div key={app.id} className="bg-white border border-zinc-200 p-4">
                                <div className="flex items-start justify-between gap-3 mb-2">
                                  <div>
                                    <p className="text-sm font-bold text-zinc-900">{f?.profiles?.full_name ?? '—'}</p>
                                    <p className="text-xs mt-0.5" style={{ color: '#5A5A5A' }}>
                                      {f?.exact_weight ? `${f.exact_weight} kg` : '—'} · {f?.profiles?.city ?? '—'}
                                    </p>
                                    {f?.disciplines && f.disciplines.length > 0 && (
                                      <div className="flex flex-wrap gap-1 mt-1">
                                        {f.disciplines.map((d) => (
                                          <span key={d} className="text-xs px-2 py-0.5 bg-zinc-100 text-zinc-600 uppercase tracking-wide">{d}</span>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                  <span className={`text-xs font-bold px-2 py-1 flex-shrink-0 ${statusClass}`}>{t(`promoters.dashboard.applicationStatus.${app.status}`, { defaultValue: app.status })}</span>
                                </div>
                                {app.message && (
                                  <p className="text-xs text-zinc-600 bg-zinc-50 px-3 py-2 mb-3 italic border border-zinc-100">
                                    &ldquo;{app.message}&rdquo;
                                  </p>
                                )}
                                {app.status === 'pending' && canMatchmake && (
                                  <div className="flex gap-2 justify-end">
                                    <button onClick={() => handleAppStatus(app.id, 'declined')} disabled={updatingApp === app.id}
                                      className="px-3 py-1.5 text-xs font-semibold border border-zinc-300 text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 transition-colors">
                                      {t('promoters.dashboard.decline')}
                                    </button>
                                    <button onClick={() => handleAppStatus(app.id, 'accepted')} disabled={updatingApp === app.id}
                                      className="px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50 transition-colors"
                                      style={{ background: '#C0001E' }}>
                                      {updatingApp === app.id ? '...' : t('promoters.dashboard.accept')}
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Registrations / Payment panel */}
                  {selectedRegEventId === ev.id && (
                    <div className="border-t border-zinc-100 bg-zinc-50 px-4 sm:px-5 py-4">
                      <p className="text-xs font-bold tracking-widest uppercase mb-3" style={{ color: '#5A5A5A' }}>
                        {t('promoters.dashboard.registrationPayments')}
                      </p>
                      {regsLoading ? (
                        <p className="text-sm text-zinc-400">{t('promoters.dashboard.loading')}</p>
                      ) : registrations.length === 0 ? (
                        <p className="text-sm text-zinc-400">{t('promoters.dashboard.noRegistrations')}</p>
                      ) : (
                        <div className="space-y-6">
                          {/* Section 1: Pending */}
                          {registrations.filter(r => r.payment_status === 'pending').length > 0 && (
                            <div>
                              <p className="text-xs font-bold uppercase tracking-widest text-amber-700 mb-2">
                                {t('promoters.dashboard.pendingPayments', { count: registrations.filter(r => r.payment_status === 'pending').length })}
                              </p>
                              <div className="space-y-2">
                                {registrations.filter(r => r.payment_status === 'pending').map((reg) => (
                                  <div key={reg.id} className="bg-white border border-zinc-200 p-3 flex flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between">
                                    <div className="min-w-0">
                                      <p className="text-sm font-bold text-zinc-900">{reg.display_name ?? reg.fighters?.profiles?.full_name ?? reg.manual_fighters?.full_name ?? '—'}</p>
                                      <p className="text-xs text-zinc-500">{reg.registered_weight_class ?? reg.fighters?.weight_class ?? reg.manual_fighters?.weight_class ?? '—'} · {reg.city ?? reg.fighters?.profiles?.city ?? reg.manual_fighters?.city ?? '—'}</p>
                                      <EligibilityStatus status={reg.eligibility_status} reasons={reg.eligibility_reasons} showReasons />
                                    </div>
                                    <span className="self-start text-xs font-bold px-2 py-1 bg-amber-50 text-amber-700 flex-shrink-0">{t('promoters.dashboard.pending')}</span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Section 2: Awaiting Confirmation (submitted) */}
                          {registrations.filter(r => r.payment_status === 'submitted').length > 0 && (
                            <div>
                              <p className="text-xs font-bold uppercase tracking-widest text-blue-700 mb-2">
                                {t('promoters.dashboard.awaitingConfirmation', { count: registrations.filter(r => r.payment_status === 'submitted').length })}
                              </p>
                              <div className="space-y-2">
                                {registrations.filter(r => r.payment_status === 'submitted').map((reg) => (
                                  <div key={reg.id} className="bg-white border border-blue-200 p-3 flex flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between">
                                    <div className="min-w-0">
                                      <p className="text-sm font-bold text-zinc-900">{reg.display_name ?? reg.fighters?.profiles?.full_name ?? reg.manual_fighters?.full_name ?? '—'}</p>
                                      <p className="text-xs text-zinc-500">{reg.registered_weight_class ?? reg.fighters?.weight_class ?? reg.manual_fighters?.weight_class ?? '—'} · {reg.city ?? reg.fighters?.profiles?.city ?? reg.manual_fighters?.city ?? '—'}</p>
                                      {reg.submitted_at && (
                                        <p className="text-xs text-blue-500 mt-0.5">
                                          {t('promoters.dashboard.submitted')}: {formatLocalizedDate(reg.submitted_at, i18n.resolvedLanguage, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                                        </p>
                                      )}
                                      <EligibilityStatus status={reg.eligibility_status} reasons={reg.eligibility_reasons} showReasons />
                                    </div>
                                    <button
                                      onClick={() => handleConfirmPayment(reg.id)}
                                      disabled={confirmingReg === reg.id}
                                      className="min-h-11 w-full px-3 py-2 text-xs font-bold text-white disabled:opacity-50 transition-colors sm:min-h-0 sm:w-auto flex-shrink-0"
                                      style={{ background: '#C0001E' }}
                                    >
                                      {confirmingReg === reg.id ? '...' : t('promoters.dashboard.confirmPayment')}
                                    </button>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Section 3: Paid (confirmed) */}
                          {registrations.filter(r => ['confirmed', 'waived'].includes(r.payment_status)).length > 0 && (
                            <div>
                              <p className="text-xs font-bold uppercase tracking-widest text-emerald-700 mb-2">
                                {t('promoters.dashboard.confirmedPayments', { count: registrations.filter(r => ['confirmed', 'waived'].includes(r.payment_status)).length })}
                              </p>
                              <div className="space-y-2">
                                {registrations.filter(r => ['confirmed', 'waived'].includes(r.payment_status)).map((reg) => (
                                  <div key={reg.id} className="bg-white border border-emerald-200 p-3 flex flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between">
                                    <div className="min-w-0">
                                      <p className="text-sm font-bold text-zinc-900">{reg.display_name ?? reg.fighters?.profiles?.full_name ?? reg.manual_fighters?.full_name ?? '—'}</p>
                                      <p className="text-xs text-zinc-500">{reg.registered_weight_class ?? reg.fighters?.weight_class ?? reg.manual_fighters?.weight_class ?? '—'} · {reg.city ?? reg.fighters?.profiles?.city ?? reg.manual_fighters?.city ?? '—'}</p>
                                      {reg.confirmed_at && (
                                        <p className="text-xs text-emerald-500 mt-0.5">
                                          {t('promoters.dashboard.confirmed')}: {formatLocalizedDate(reg.confirmed_at, i18n.resolvedLanguage, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                                        </p>
                                      )}
                                      <EligibilityStatus status={reg.eligibility_status} reasons={reg.eligibility_reasons} showReasons />
                                    </div>
                                    <span className="self-start text-xs font-bold px-2 py-1 bg-emerald-50 text-emerald-700 flex-shrink-0">{reg.payment_status === 'waived' ? t('promoters.dashboard.waived') : t('promoters.dashboard.paid')}</span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* ── Manual fighters (roster) ── */}
        {profile && ownsActiveOrganization && (
          <div id="fighter-roster" className="mt-12 scroll-mt-24 border-t border-zinc-100 pt-8">
            <ManualFighterManager creatorId={profile.id} />
          </div>
        )}
      </main>

      <Footer />
    </div>
  );
}
