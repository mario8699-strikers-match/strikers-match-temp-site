'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { authService } from '@/services/authService';
import { canCreateEvent } from '@/lib/eventPermissions';
import { VENDOR_ROLES } from '@/types';
import { getMyPromoterOrganizations } from '@/services/promoterTeamService';
import type { Profile, PromoterOrganizationRole } from '@/types';

type ActivePage = 'home' | 'events' | 'fighters' | 'professionals' | 'promoters' | 'managers' | 'sponsors' | 'gallery' | 'pricing' | 'login' | 'register' | null;

interface NavbarProps {
  activePage?: ActivePage;
}

const NAV_LINKS: { href: string; key: ActivePage }[] = [
  { href: '/events',        key: 'events' },
  { href: '/fighters',      key: 'fighters' },
  { href: '/directorio',    key: 'gallery' },
  { href: '/promoters',     key: 'promoters' },
  { href: '/managers',      key: 'managers' },
  { href: '/sponsors',      key: 'sponsors' },
  { href: '/pricing',       key: 'pricing' },
];

function profileLink(role: string): { labelKey: string; href: string }[] {
  switch (role) {
    case 'fighter':  return [{ labelKey: 'nav.myProfile', href: '/fighter/profile' }, { labelKey: 'nav.myFights', href: '/fighter/matches' }];
    case 'spectator': return [{ labelKey: 'nav.following', href: '/following' }, { labelKey: 'nav.myProfile', href: '/profile' }];
    case 'promoter': return [{ labelKey: 'nav.myDashboard', href: '/promoter/dashboard' }, { labelKey: 'nav.analytics', href: '/promoter/analytics' }, { labelKey: 'nav.myProfile', href: '/profile' }];
    case 'manager':  return [{ labelKey: 'nav.myDashboard', href: '/manager/dashboard' }, { labelKey: 'nav.analytics', href: '/promoter/analytics' }, { labelKey: 'nav.myProfile', href: '/manager/profile' }];
    case 'sponsor':  return [{ labelKey: 'nav.myDashboard', href: '/sponsor/dashboard' }, { labelKey: 'nav.myProfile', href: '/profile' }];
    case 'admin':    return [{ labelKey: 'nav.admin', href: '/admin' }];
    case 'fighter_profile_creator': return [{ labelKey: 'nav.fighterOnboarding', href: '/fighter-onboarding' }];
    default:
      if (VENDOR_ROLES.includes(role as typeof VENDOR_ROLES[number])) {
        return [{ labelKey: 'nav.myProfile', href: '/vendor/profile' }];
      }
      return [];
  }
}

export function Navbar({ activePage }: NavbarProps) {
  const { t } = useTranslation(['navigation', 'promoters']);
  const [profile, setProfile] = useState<Profile | null | undefined>(undefined);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [hasPromoterTeamDashboard, setHasPromoterTeamDashboard] = useState(false);
  const [promoterTeamRole, setPromoterTeamRole] = useState<PromoterOrganizationRole | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    authService.getSession().then(async ({ data }) => {
      const nextProfile = data?.profile ?? null;
      setProfile(nextProfile);
      if (nextProfile) {
        const result = await getMyPromoterOrganizations();
        setHasPromoterTeamDashboard((result.data?.length ?? 0) > 0);
        setPromoterTeamRole(result.data?.[0]?.team_role ?? null);
      }
    });
  }, []);

  // Close menu on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMobileOpen(false);
      }
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  // Close menu on route change / resize to desktop
  useEffect(() => {
    const handleResize = () => { if (window.innerWidth >= 768) setMobileOpen(false); };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Close user dropdown on Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setUserMenuOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const handleLogout = async () => {
    const { supabase } = await import('@/lib/supabaseClient');
    await supabase.auth.signOut();
    window.location.href = '/';
  };

  const resetDemoGuide = () => {
    Object.keys(localStorage).forEach((key) => {
      if (key.startsWith('sm_onboarding_') || key.startsWith('sm_whats_new_')) {
        localStorage.removeItem(key);
      }
    });
    sessionStorage.removeItem('sm_onboarding_active');
    sessionStorage.removeItem('sm_onboarding_shown_session');
    setUserMenuOpen(false);
    setMobileOpen(false);
    window.location.reload();
  };

  const linkClass = (page: ActivePage) =>
    `px-3 py-2 text-sm font-semibold tracking-wide transition-colors ${
      activePage === page
        ? 'text-white border-b-2 border-[#C0001E]'
        : 'text-[#9A9A9A] hover:text-white'
    }`;

  const mobileLinkClass = (page: ActivePage) =>
    `block px-6 py-3 text-sm font-bold tracking-wide uppercase transition-colors ${
      activePage === page ? 'text-white bg-[#1A1A1A]' : 'text-[#9A9A9A] hover:text-white hover:bg-[#1A1A1A]'
    }`;

  const isLoggedIn = profile !== undefined && profile !== null;
  const accountRoleLabel = promoterTeamRole
    ? t(`promoters:promoters.team.roles.${promoterTeamRole}.label`)
    : profile?.role;
  const userLinks = profile ? profileLink(profile.role) : [];
  if (
    profile
    && profile.role !== 'fighter_profile_creator'
    && !userLinks.some((link) => link.href === '/following')
  ) {
    userLinks.push({ labelKey: 'nav.following', href: '/following' });
  }
  if (
    profile
    && hasPromoterTeamDashboard
    && !userLinks.some((link) => link.href === '/promoter/dashboard')
  ) {
    userLinks.unshift({ labelKey: 'nav.teamDashboard', href: '/promoter/dashboard' });
  }

  // Hamburger icon (renders for both logged-in desktop and all mobile)
  const hamburgerBtn = (
    <button
      onClick={() => setMobileOpen((o) => !o)}
      className="flex flex-col justify-center items-center w-9 h-9 gap-1.5 border border-[#3A3A3A] hover:border-[#5A5A5A] transition-colors flex-shrink-0"
      aria-label={t('nav.menu')}
    >
      <span className={`block w-5 h-0.5 bg-white transition-all duration-200 ${mobileOpen ? 'rotate-45 translate-y-2' : ''}`} />
      <span className={`block w-5 h-0.5 bg-white transition-all duration-200 ${mobileOpen ? 'opacity-0' : ''}`} />
      <span className={`block w-5 h-0.5 bg-white transition-all duration-200 ${mobileOpen ? '-rotate-45 -translate-y-2' : ''}`} />
    </button>
  );

  return (
    <div className="relative" ref={menuRef}>
      <header className="bg-[#0A0A0A] border-b border-[#1A1A1A]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-16">

            {/* Logo */}
            <Link href="/" className="flex-shrink-0">
              <Image
                src="/strikers-logo.png"
                alt="Strikers Match"
                height={56}
                width={56}
                className="h-14 w-14 object-contain"
                loading="eager"
              />
            </Link>

            {/* Desktop Nav */}
            <nav className="hidden md:flex space-x-1">
              {!isLoggedIn && (
                <Link href="/" className={linkClass('home')}>{t('nav.home')}</Link>
              )}
              {NAV_LINKS.map(({ href, key }) => (
                <Link key={href} href={href} className={linkClass(key as ActivePage)}>
                  {t(`nav.${key}`)}
                </Link>
              ))}
            </nav>

            {/* Right side */}
            <div className="flex items-center gap-3">
              {isLoggedIn ? (
                <>
                  {/* Desktop logged-in: avatar/name dropdown */}
                  <div className="hidden md:flex items-center gap-3" ref={userMenuRef}>
                    <div className="relative">
                      <button
                        onClick={() => setUserMenuOpen((o) => !o)}
                        aria-expanded={userMenuOpen}
                        aria-haspopup="menu"
                        className="flex items-center gap-2 px-3 py-1.5 border border-[#3A3A3A] hover:border-[#5A5A5A] transition-colors"
                      >
                        <span className="flex items-center justify-center w-7 h-7 bg-[#C0001E] text-white text-xs font-bold uppercase">
                          {(profile.full_name || profile.role || '?').trim().charAt(0)}
                        </span>
                        <span className="text-sm font-semibold text-white max-w-[140px] truncate">
                          {profile.full_name || profile.role}
                        </span>
                        <svg
                          className={`w-3 h-3 text-[#9A9A9A] transition-transform ${userMenuOpen ? 'rotate-180' : ''}`}
                          fill="none" stroke="currentColor" viewBox="0 0 24 24"
                        >
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
                        </svg>
                      </button>

                      {userMenuOpen && (
                        <div
                          role="menu"
                          className="absolute right-0 top-full mt-2 min-w-[220px] bg-[#0A0A0A] border border-[#2A2A2A] shadow-2xl z-50"
                        >
                          <div className="px-4 py-3 border-b border-[#1A1A1A]">
                            <p className="text-sm font-semibold text-white truncate">
                              {profile.full_name || profile.role}
                            </p>
                            <p className="text-xs text-[#5A5A5A] uppercase tracking-widest mt-0.5">
                              {accountRoleLabel}
                            </p>
                          </div>
                          <div className="py-1">
                            {userLinks.map(({ labelKey, href }) => (
                              <Link
                                key={href}
                                href={href}
                                onClick={() => setUserMenuOpen(false)}
                                className="block px-4 py-2.5 text-sm font-semibold text-[#CCCCCC] hover:text-white hover:bg-[#1A1A1A] transition-colors"
                              >
                                {t(labelKey)}
                              </Link>
                            ))}
                          </div>
                          <div className="border-t border-[#1A1A1A] py-1">
                            <button
                              onClick={resetDemoGuide}
                              className="w-full text-left px-4 py-2.5 text-sm font-semibold text-[#CCCCCC] hover:text-white hover:bg-[#1A1A1A] transition-colors"
                            >
                              {t('nav.resetGuide')}
                            </button>
                            <button
                              onClick={() => { setUserMenuOpen(false); handleLogout(); }}
                              className="w-full text-left px-4 py-2.5 text-sm font-semibold text-[#C0001E] hover:bg-[#1A1A1A] transition-colors"
                            >
                              {t('nav.logout')}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                  {/* Mobile logged-in: hamburger only */}
                  <div className="flex md:hidden">
                    {hamburgerBtn}
                  </div>
                </>
              ) : (
                <>
                  {/* Desktop logged-out: inline items */}
                  <div className="hidden md:flex items-center gap-3">
                    <Link href="/login" className="text-sm font-semibold text-[#9A9A9A] hover:text-white transition-colors">
                      {t('nav.login')}
                    </Link>
                    <Link href="/register" className="px-4 py-2 text-xs font-bold tracking-widest uppercase text-white bg-[#C0001E] hover:bg-[#9A0018] transition-colors">
                      {t('nav.register')}
                    </Link>
                  </div>
                  {/* Mobile logged-out: hamburger only */}
                  <div className="flex md:hidden">
                    {hamburgerBtn}
                  </div>
                </>
              )}
            </div>

          </div>
        </div>
      </header>

      {/* ── Mobile / logged-in dropdown menu ── */}
      {mobileOpen && (
        <div className="absolute top-full left-0 right-0 bg-[#0A0A0A] border-b border-[#2A2A2A] z-50 shadow-2xl">

          {/* Nav links — always shown in mobile, only in dropdown for logged-in on desktop too */}
          <nav className="border-b border-[#1A1A1A] md:hidden">
            {!isLoggedIn && (
              <Link href="/" onClick={() => setMobileOpen(false)} className={mobileLinkClass('home')}>{t('nav.home')}</Link>
            )}
            {NAV_LINKS.map(({ href, key }) => (
              <Link key={href} href={href} onClick={() => setMobileOpen(false)} className={mobileLinkClass(key as ActivePage)}>
                {t(`nav.${key}`)}
              </Link>
            ))}
          </nav>

          {isLoggedIn ? (
            <>
              {/* Profile links */}
              <div className="py-2">
                {userLinks.map(({ labelKey, href }) => (
                  <Link
                    key={href}
                    href={href}
                    onClick={() => setMobileOpen(false)}
                    className="block px-6 py-3 text-sm font-bold text-white hover:bg-[#1A1A1A] transition-colors"
                  >
                    {t(labelKey)}
                  </Link>
                ))}
                {canCreateEvent(profile.role) && (
                  <Link
                    href="/events/create"
                    onClick={() => setMobileOpen(false)}
                    className="block px-6 py-3 text-sm font-bold text-[#C0001E] hover:bg-[#1A1A1A] transition-colors"
                  >
                    + {t('nav.createEvent')}
                  </Link>
                )}
              </div>
              {/* Logout */}
              <div className="border-t border-[#1A1A1A] py-2">
                <button
                  onClick={resetDemoGuide}
                  className="w-full text-left px-6 py-3 text-sm font-bold text-white hover:bg-[#1A1A1A] transition-colors"
                >
                  {t('nav.resetGuide')}
                </button>
                <button
                  onClick={handleLogout}
                  className="w-full text-left px-6 py-3 text-sm font-bold text-[#C0001E] hover:bg-[#1A1A1A] transition-colors"
                >
                  {t('nav.logout')}
                </button>
              </div>
            </>
          ) : (
            /* Logged-out CTAs */
            <div className="px-6 py-4 flex flex-col gap-3">
              <Link
                href="/login"
                onClick={() => setMobileOpen(false)}
                className="w-full text-center py-3 text-xs font-bold tracking-widest uppercase text-white border border-[#3A3A3A] hover:border-white transition-colors"
              >
                {t('nav.login')}
              </Link>
              <Link
                href="/register"
                onClick={() => setMobileOpen(false)}
                className="w-full text-center py-3 text-xs font-bold tracking-widest uppercase text-white bg-[#C0001E] hover:bg-[#9A0018] transition-colors"
              >
                {t('nav.register')}
              </Link>
            </div>
          )}

        </div>
      )}
    </div>
  );
}
