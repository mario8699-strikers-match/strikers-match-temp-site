import 'server-only';

import { cache } from 'react';
import { createClient } from '@supabase/supabase-js';
import { isUuidIdentifier } from '@/lib/publicUrls';
import {
  VENDOR_ROLES,
  type BusinessListing,
  type BusinessListingMedia,
  type Event,
  type FighterWithProfile,
  type FighterDisciplineRecord,
  type ManualFighterWithCreator,
  type UserRole,
} from '@/types';

export interface PublicEventSeo extends Event {
  profiles: { full_name: string } | null;
}

export interface PublicFighterSeo {
  id: string;
  slug: string;
  nickname: string | null;
  bio: string | null;
  weight_class: string | null;
  exact_weight: number | null;
  disciplines: string[] | null;
  nationalities: string[] | null;
  gym_name: string | null;
  state: string | null;
  experience_level: string | null;
  photo_url: string | null;
  record_wins: number;
  record_losses: number;
  record_draws: number;
  is_hidden: boolean | null;
  created_at: string;
  profiles: {
    full_name: string;
    city: string | null;
    state: string | null;
    country: string | null;
    country_code?: string | null;
    instagram?: string | null;
    is_banned: boolean | null;
  } | null;
}

export interface PublicManualFighterSeo {
  id: string;
  slug: string;
  full_name: string;
  nickname: string | null;
  bio: string | null;
  weight_class: string | null;
  disciplines: string[] | null;
  discipline: string | null;
  nationalities: string[] | null;
  city: string | null;
  state: string | null;
  country: string | null;
  country_code: string | null;
  gym_name: string | null;
  instagram: string | null;
  experience_level: string | null;
  photo_url: string | null;
  exact_weight: number | null;
  record_wins: number;
  record_losses: number;
  record_draws: number;
  created_at: string;
}

export interface PublicProfessionalSeo {
  id: string;
  slug: string;
  full_name: string;
  role: UserRole;
  additional_roles: UserRole[] | null;
  city: string | null;
  state: string | null;
  country: string | null;
  bio: string | null;
  photo_url: string | null;
  is_banned: boolean | null;
  updated_at: string;
}

export interface PublicBusinessListingSeo extends BusinessListing {
  media: BusinessListingMedia[];
}

export interface PublicProfileCard {
  id: string;
  slug: string;
  full_name: string;
  role: UserRole;
  additional_roles: UserRole[] | null;
  city: string | null;
  state: string | null;
  country: string | null;
  bio: string | null;
  instagram: string | null;
  photo_url: string | null;
  promoter_federation_status: 'federated' | 'independent' | null;
  is_available: boolean;
  is_banned: boolean | null;
  created_at: string;
  updated_at: string;
}

interface SitemapRecord {
  id: string;
  slug?: string | null;
  updated_at?: string | null;
  created_at?: string | null;
}

export type PublicPromoterCard = PublicProfileCard & { latestFlyer: string | null; eventCount: number };
export type PublicManagerCard = PublicProfileCard & { rosterCount: number };

const PUBLIC_PROFILE_CARD_COLUMNS = 'id,full_name,role,additional_roles,city,state,country,bio,instagram,photo_url,promoter_federation_status,is_available,is_banned,created_at,updated_at,slug';

function getPublicClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return null;

  return createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

function getInternalServerClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRoleKey) return null;

  return createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

function isFemaleDivision(value: string | null | undefined): boolean {
  const normalized = value
    ?.trim()
    .toLocaleLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  return normalized === 'female'
    || normalized === 'femenino'
    || normalized === 'feminino'
    || normalized === 'mujer'
    || normalized === 'женский';
}

export const getPublicEventSeo = cache(async (identifier: string): Promise<PublicEventSeo | null> => {
  const client = getPublicClient();
  if (!client) return null;
  try {
    const { data, error } = await client
      .from('events')
      .select('id,slug,promoter_id,event_name,event_date,event_time,city,venue,country_code,region_code,timezone,currency,weight_class_needed,weight_classes_needed,disciplines_needed,purse_amount,signup_fee,notes,flyer_url,status,created_at,profiles!events_promoter_id_fkey(full_name)')
      .eq(isUuidIdentifier(identifier) ? 'id' : 'slug', identifier)
      .maybeSingle();
    if (error || !data) return null;
    return data as unknown as PublicEventSeo;
  } catch {
    return null;
  }
});

export const getPublicFighterSeo = cache(async (identifier: string): Promise<PublicFighterSeo | null> => {
  const client = getPublicClient();
  if (!client) return null;
  try {
    const { data, error } = await client
      .from('public_fighters')
      .select('id,slug,nickname,bio,weight_class,exact_weight,disciplines,nationalities,gym_name,state,experience_level,photo_url,record_wins,record_losses,record_draws,is_hidden,created_at,profiles')
      .eq(isUuidIdentifier(identifier) ? 'id' : 'slug', identifier)
      .maybeSingle();
    if (error || !data) return null;
    return data as unknown as PublicFighterSeo;
  } catch {
    return null;
  }
});

export const getPublicManualFighterSeo = cache(async (identifier: string): Promise<PublicManualFighterSeo | null> => {
  const client = getPublicClient();
  if (!client) return null;
  try {
    const { data, error } = await client
      .from('public_manual_fighters')
      .select('id,slug,full_name,nickname,bio,weight_class,exact_weight,discipline,disciplines,nationalities,city,state,country,country_code,gym_name,instagram,experience_level,photo_url,record_wins,record_losses,record_draws,created_at')
      .eq(isUuidIdentifier(identifier) ? 'id' : 'slug', identifier)
      .maybeSingle();
    if (error || !data) return null;
    return data as PublicManualFighterSeo;
  } catch {
    return null;
  }
});

export const getPublicProfessionalSeo = cache(async (identifier: string): Promise<PublicProfessionalSeo | null> => {
  const client = getPublicClient();
  if (!client) return null;
  try {
    const { data, error } = await client
      .from('public_profiles')
      .select('id,full_name,role,additional_roles,city,state,country,bio,photo_url,is_banned,updated_at,slug')
      .eq(isUuidIdentifier(identifier) ? 'id' : 'slug', identifier)
      .maybeSingle();
    if (error || !data) return null;

    const profile = data as PublicProfessionalSeo;
    const roles = [profile.role, ...(profile.additional_roles ?? [])];
    if (profile.is_banned || !roles.some((role) => VENDOR_ROLES.includes(role))) return null;
    return profile;
  } catch {
    return null;
  }
});

export const getPublicBusinessListingForProfessional = cache(async (profileId: string): Promise<PublicBusinessListingSeo | null> => {
  const client = getPublicClient();
  if (!client) return null;
  try {
    const { data, error } = await client
      .from('business_listings')
      .select('*')
      .eq('source_profile_id', profileId)
      .eq('status', 'published')
      .maybeSingle();
    if (error || !data) return null;

    const { data: media } = await client
      .from('business_listing_media')
      .select('*')
      .eq('listing_id', data.id)
      .order('sort_order')
      .order('created_at');

    return {
      ...(data as BusinessListing),
      media: (media ?? []) as BusinessListingMedia[],
    };
  } catch {
    return null;
  }
});

export const getPublicBusinessListingSeo = cache(async (slug: string): Promise<PublicBusinessListingSeo | null> => {
  const client = getPublicClient();
  if (!client) return null;
  try {
    const { data, error } = await client
      .from('business_listings')
      .select('*')
      .eq('slug', slug)
      .eq('status', 'published')
      .maybeSingle();
    if (error || !data) return null;

    const { data: media } = await client
      .from('business_listing_media')
      .select('*')
      .eq('listing_id', data.id)
      .order('sort_order')
      .order('created_at');

    return {
      ...(data as BusinessListing),
      media: (media ?? []) as BusinessListingMedia[],
    };
  } catch {
    return null;
  }
});

export const getPublicEventsForPage = cache(async (): Promise<Event[]> => {
  const client = getPublicClient();
  if (!client) return [];
  try {
    const today = new Date().toISOString().split('T')[0];
    const { data, error } = await client
      .from('events')
      .select('*')
      .eq('status', 'published')
      .or(`event_date.is.null,event_date.gte.${today}`)
      .order('event_date', { ascending: true });
    if (error) return [];
    return (data ?? []) as Event[];
  } catch {
    return [];
  }
});

export const getPublicFightersForPage = cache(async (): Promise<{
  registered: FighterWithProfile[];
  manual: ManualFighterWithCreator[];
}> => {
  const client = getPublicClient();
  if (!client) return { registered: [], manual: [] };
  try {
    const [registeredResult, manualResult] = await Promise.all([
      client
        .from('public_fighters')
        .select('*')
        .order('created_at', { ascending: false }),
      client
        .from('public_manual_fighters')
        .select('*')
        .order('created_at', { ascending: false }),
    ]);

    const registered = (registeredResult.data ?? []) as unknown as FighterWithProfile[];
    const manual = (manualResult.data ?? []) as unknown as ManualFighterWithCreator[];
    const [registeredRecordsResult, manualRecordsResult] = await Promise.all([
      registered.length > 0
        ? client.from('fighter_discipline_records').select('*').in('fighter_id', registered.map((fighter) => fighter.id))
        : Promise.resolve({ data: [] }),
      manual.length > 0
        ? client.from('fighter_discipline_records').select('*').in('manual_fighter_id', manual.map((fighter) => fighter.id))
        : Promise.resolve({ data: [] }),
    ]);
    const registeredRecords = (registeredRecordsResult.data ?? []) as FighterDisciplineRecord[];
    const manualRecords = (manualRecordsResult.data ?? []) as FighterDisciplineRecord[];

    return {
      registered: registered.map((fighter) => ({
        ...fighter,
        discipline_records: registeredRecords.filter((record) => record.fighter_id === fighter.id),
      })),
      manual: manual.map((fighter) => ({
        ...fighter,
        discipline_records: manualRecords.filter((record) => record.manual_fighter_id === fighter.id),
      })),
    };
  } catch {
    return { registered: [], manual: [] };
  }
});

export const getPublicWomenFightersForPage = cache(async (): Promise<{
  registered: FighterWithProfile[];
  manual: ManualFighterWithCreator[];
}> => {
  const internalClient = getInternalServerClient();
  if (!internalClient) return { registered: [], manual: [] };

  try {
    const [publicFighters, registeredGenderResult, manualGenderResult] = await Promise.all([
      getPublicFightersForPage(),
      internalClient.from('fighters').select('id,gender_division'),
      internalClient.from('manual_fighters').select('id,gender_division'),
    ]);

    if (registeredGenderResult.error || manualGenderResult.error) {
      return { registered: [], manual: [] };
    }

    const registeredIds = new Set((registeredGenderResult.data ?? [])
      .filter((fighter) => isFemaleDivision(fighter.gender_division))
      .map((fighter) => fighter.id));
    const manualIds = new Set((manualGenderResult.data ?? [])
      .filter((fighter) => isFemaleDivision(fighter.gender_division))
      .map((fighter) => fighter.id));

    return {
      registered: publicFighters.registered.filter((fighter) => registeredIds.has(fighter.id)),
      manual: publicFighters.manual.filter((fighter) => manualIds.has(fighter.id)),
    };
  } catch {
    return { registered: [], manual: [] };
  }
});

export const getPublicDirectoryForPage = cache(async (): Promise<{
  listings: BusinessListing[];
  profiles: PublicProfileCard[];
}> => {
  const client = getPublicClient();
  if (!client) return { listings: [], profiles: [] };
  try {
    const [listingResult, primaryResult, additionalResult] = await Promise.all([
      client
        .from('business_listings')
        .select('*')
        .eq('status', 'published')
        .order('is_featured', { ascending: false })
        .order('created_at', { ascending: false }),
      client.from('public_profiles').select(PUBLIC_PROFILE_CARD_COLUMNS).in('role', VENDOR_ROLES).order('created_at', { ascending: false }),
      client.from('public_profiles').select(PUBLIC_PROFILE_CARD_COLUMNS).overlaps('additional_roles', VENDOR_ROLES).order('created_at', { ascending: false }),
    ]);

    const profiles = new Map<string, PublicProfileCard>();
    for (const profile of [...(primaryResult.data ?? []), ...(additionalResult.data ?? [])] as PublicProfileCard[]) {
      profiles.set(profile.id, profile);
    }

    const listings = (listingResult.data ?? []) as BusinessListing[];
    const upgradedProfileIds = new Set(listings.map((listing) => listing.source_profile_id).filter(Boolean));
    return {
      listings,
      profiles: Array.from(profiles.values())
        .filter((profile) => !upgradedProfileIds.has(profile.id))
        .sort((a, b) => b.created_at.localeCompare(a.created_at)),
    };
  } catch {
    return { listings: [], profiles: [] };
  }
});

export const getPublicPromotersForPage = cache(async (): Promise<PublicPromoterCard[]> => {
  const client = getPublicClient();
  if (!client) return [];
  try {
    const [profileResult, eventResult] = await Promise.all([
      client.from('public_profiles').select(PUBLIC_PROFILE_CARD_COLUMNS).eq('role', 'promoter').order('full_name'),
      client.from('events').select('promoter_id,flyer_url,event_date').eq('status', 'published').order('event_date', { ascending: false }),
    ]);
    if (profileResult.error) return [];

    const flyerMap = new Map<string, string>();
    const countMap = new Map<string, number>();
    for (const event of eventResult.data ?? []) {
      countMap.set(event.promoter_id, (countMap.get(event.promoter_id) ?? 0) + 1);
      if (event.flyer_url && !flyerMap.has(event.promoter_id)) flyerMap.set(event.promoter_id, event.flyer_url);
    }

    return ((profileResult.data ?? []) as PublicProfileCard[]).map((profile) => ({
      ...profile,
      latestFlyer: flyerMap.get(profile.id) ?? null,
      eventCount: countMap.get(profile.id) ?? 0,
    }));
  } catch {
    return [];
  }
});

export const getPublicManagersForPage = cache(async (): Promise<PublicManagerCard[]> => {
  const client = getPublicClient();
  if (!client) return [];
  try {
    const [profileResult, rosterResult] = await Promise.all([
      client.from('public_profiles').select(PUBLIC_PROFILE_CARD_COLUMNS).eq('role', 'manager').order('full_name'),
      client.from('manager_fighters').select('manager_id'),
    ]);
    if (profileResult.error) return [];

    const countMap = new Map<string, number>();
    for (const row of rosterResult.data ?? []) {
      countMap.set(row.manager_id, (countMap.get(row.manager_id) ?? 0) + 1);
    }

    return ((profileResult.data ?? []) as PublicProfileCard[]).map((profile) => ({
      ...profile,
      rosterCount: countMap.get(profile.id) ?? 0,
    }));
  } catch {
    return [];
  }
});

export const getPublicSponsorsForPage = cache(async (): Promise<PublicProfileCard[]> => {
  const client = getPublicClient();
  if (!client) return [];
  try {
    const { data, error } = await client
      .from('public_profiles')
      .select(PUBLIC_PROFILE_CARD_COLUMNS)
      .eq('role', 'sponsor')
      .order('full_name');
    if (error) return [];
    return (data ?? []) as PublicProfileCard[];
  } catch {
    return [];
  }
});

export async function getSitemapRecords(): Promise<{
  events: SitemapRecord[];
  fighters: SitemapRecord[];
  manualFighters: SitemapRecord[];
  professionals: SitemapRecord[];
  businessListings: SitemapRecord[];
}> {
  const client = getPublicClient();
  const empty = { events: [], fighters: [], manualFighters: [], professionals: [], businessListings: [] };
  if (!client) return empty;

  try {
    const [eventsResult, fightersResult, manualResult, primaryProfilesResult, additionalProfilesResult, businessListingsResult] = await Promise.all([
      client.from('events').select('id,slug,created_at').eq('status', 'published'),
      client
        .from('public_fighters')
        .select('id,slug,created_at'),
      client.from('public_manual_fighters').select('id,slug,created_at'),
      client.from('public_profiles').select('id,slug,updated_at').in('role', VENDOR_ROLES),
      client.from('public_profiles').select('id,slug,updated_at').overlaps('additional_roles', VENDOR_ROLES),
      client.from('business_listings').select('id,slug,source_profile_id,updated_at').eq('status', 'published'),
    ]);

    const professionalMap = new Map<string, SitemapRecord>();
    for (const profile of [...(primaryProfilesResult.data ?? []), ...(additionalProfilesResult.data ?? [])]) {
      professionalMap.set(profile.id, profile);
    }

    const businessListings = (businessListingsResult.data ?? []) as Array<SitemapRecord & { source_profile_id?: string | null }>;
    const upgradedProfileIds = new Set(businessListings.map((listing) => listing.source_profile_id).filter(Boolean));
    return {
      events: (eventsResult.data ?? []) as SitemapRecord[],
      fighters: (fightersResult.data ?? []) as SitemapRecord[],
      manualFighters: (manualResult.data ?? []) as SitemapRecord[],
      professionals: Array.from(professionalMap.values()).filter((profile) => !upgradedProfileIds.has(profile.id)),
      businessListings,
    };
  } catch {
    return empty;
  }
}
