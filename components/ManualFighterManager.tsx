'use client';

import Image from 'next/image';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CountrySearchSelect } from '@/components/CountrySearchSelect';
import { DisciplineRecordEditor } from '@/components/DisciplineRecordEditor';
import { DisciplineRecordSummary } from '@/components/DisciplineRecordSummary';
import { FighterMediaEditor } from '@/components/FighterMediaEditor';
import { FighterPhotoGalleryEditor } from '@/components/FighterPhotoGalleryEditor';
import { manualFighterService } from '@/services/manualFighterService';
import type { ManualFighter } from '@/types';
import { manualFighterPublicPath } from '@/lib/publicUrls';
import { GenderDivisionCheckboxes } from '@/components/GenderDivisionCheckboxes';
import { DISCIPLINE_OPTIONS, normalizeDisciplineList } from '@/lib/disciplines';
import {
  buildDisciplineRecordDraft,
  disciplineRecordRows,
  primaryDisciplineRecord,
  type DisciplineRecordDraft,
} from '@/lib/disciplineRecords';
import { countryFlagEmoji, getCountryName, getCountryOptions } from '@/lib/countries';
import { deleteFile, uploadFile } from '@/lib/storageClient';
import {
  getSocialMediaDisplayValue,
  getSocialMediaHref,
  isValidSocialMediaIdentifier,
  normalizeSocialMediaIdentifier,
} from '@/lib/socialMedia';
import { FIGHTER_BIO_MAX_LENGTH } from '@/lib/fighterProfile';
import { MAX_FIGHTER_PROFILE_PHOTOS, normalizeFighterPhotos } from '@/lib/fighterPhotos';
import { syncFighterBioTranslations } from '@/lib/fighterBioTranslationClient';
import {
  isValidFighterMediaUrl,
  mediaDraftFromLinks,
  mediaRowsFromDraft,
  type FighterMediaDraftItem,
} from '@/lib/fighterMedia';

const ACCEPTED_PHOTO_TYPES = 'image/jpeg,image/png,image/webp,image/gif,image/avif';
const MAX_PHOTO_BYTES = 10 * 1024 * 1024;

interface Props {
  creatorId: string;
  // Label for the section (e.g. "Mis Peleadores" / "Roster del Promotor")
  sectionLabel?: string;
  // Description shown under the header
  description?: string;
  // Pre-fill the team field when the roster belongs to a gym profile.
  defaultGymName?: string;
  // Opens the add-fighter form when this roster instance is first mounted.
  initiallyOpen?: boolean;
}

type RequiredProfileDraft = {
  fullName: string;
  exactWeight: string;
  disciplines: string[];
  countryCode: string;
  nationality: string;
  gymName: string;
  instagram: string;
  disciplineRecords: DisciplineRecordDraft;
  mediaLinks: FighterMediaDraftItem[];
};

export function ManualFighterManager({
  creatorId,
  sectionLabel,
  description,
  defaultGymName = '',
  initiallyOpen = false,
}: Props) {
  const { t, i18n } = useTranslation('fighters');
  const resolvedSectionLabel = sectionLabel ?? t('fighters.rosterManager.sectionLabel');
  const resolvedDescription = description ?? t('fighters.rosterManager.description');
  const countryOptions = useMemo(
    () => getCountryOptions(i18n.resolvedLanguage || i18n.language),
    [i18n.resolvedLanguage, i18n.language],
  );
  const [manualFighters, setManualFighters] = useState<ManualFighter[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(initiallyOpen);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [uploadingPhotoId, setUploadingPhotoId] = useState<string | null>(null);
  const [savingInstagramId, setSavingInstagramId] = useState<string | null>(null);
  const [savingCountryId, setSavingCountryId] = useState<string | null>(null);
  const [savingTravelId, setSavingTravelId] = useState<string | null>(null);
  const [instagramDrafts, setInstagramDrafts] = useState<Record<string, string>>({});
  const [countryDrafts, setCountryDrafts] = useState<Record<string, string>>({});
  const [editingFighterId, setEditingFighterId] = useState<string | null>(null);
  const [requiredProfileDraft, setRequiredProfileDraft] = useState<RequiredProfileDraft | null>(null);
  const [savingRequiredProfileId, setSavingRequiredProfileId] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [nickname, setNickname] = useState('');
  const [disciplines, setDisciplines] = useState<string[]>([]);
  const [wins, setWins] = useState('0');
  const [losses, setLosses] = useState('0');
  const [draws, setDraws] = useState('0');
  const [disciplineRecordDraft, setDisciplineRecordDraft] = useState<DisciplineRecordDraft>({});
  const [mediaDraft, setMediaDraft] = useState<FighterMediaDraftItem[]>([]);
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [city, setCity] = useState('');
  const [state, setStateField] = useState('');
  const [currentCountry, setCurrentCountry] = useState('');
  const [nationality, setNationality] = useState('');
  const [gym, setGym] = useState(defaultGymName);
  const [instagram, setInstagram] = useState('');
  const [level, setLevel] = useState<'amateur' | 'pro'>('amateur');
  const [notes, setNotes] = useState('');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [bio, setBio] = useState('');
  const [isAvailable, setIsAvailable] = useState(true);
  const [isPublic, setIsPublic] = useState(true);
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [genderDivision, setGenderDivision] = useState('');
  const [exactWeight, setExactWeight] = useState('');
  const [heightCm, setHeightCm] = useState('');
  const [availableToTravelInternationally, setAvailableToTravelInternationally] = useState(false);
  const [requestedWeight, setRequestedWeight] = useState('');
  const [minimumWeight, setMinimumWeight] = useState('');
  const [maximumWeight, setMaximumWeight] = useState('');
  const [skillRating, setSkillRating] = useState('');
  const [rulesets, setRulesets] = useState('');
  const [koWins, setKoWins] = useState('0');
  const [tkoWins, setTkoWins] = useState('0');
  const [koLosses, setKoLosses] = useState('0');
  const [tkoLosses, setTkoLosses] = useState('0');
  const [availableFrom, setAvailableFrom] = useState('');
  const [availableTo, setAvailableTo] = useState('');
  const [lastFightAt, setLastFightAt] = useState('');
  const [lastKoLossAt, setLastKoLossAt] = useState('');
  const [restrictions, setRestrictions] = useState('');

  useEffect(() => {
    manualFighterService.getByCreator(creatorId).then(({ data }) => {
      const fighters = data ?? [];
      setManualFighters(fighters);
      setInstagramDrafts(Object.fromEntries(
        fighters.map((fighter) => [fighter.id, fighter.instagram ?? '']),
      ));
      setCountryDrafts(Object.fromEntries(
        fighters.map((fighter) => [fighter.id, fighter.country_code ?? '']),
      ));
      setLoading(false);
      if (typeof window !== 'undefined') {
        const requestedFighterId = new URLSearchParams(window.location.search).get('rosterFighter');
        const requestedFighter = fighters.find((fighter) => fighter.id === requestedFighterId);
        if (requestedFighter) {
          setEditingFighterId(requestedFighter.id);
          setRequiredProfileDraft({
            fullName: requestedFighter.full_name,
            exactWeight: requestedFighter.exact_weight != null ? String(requestedFighter.exact_weight) : '',
            disciplines: normalizeDisciplineList(requestedFighter.disciplines, requestedFighter.discipline),
            countryCode: requestedFighter.country_code ?? '',
            nationality: requestedFighter.nationalities?.[0] ?? '',
            gymName: requestedFighter.gym_name ?? '',
            instagram: requestedFighter.instagram ?? '',
            disciplineRecords: buildDisciplineRecordDraft(
              normalizeDisciplineList(requestedFighter.disciplines, requestedFighter.discipline),
              requestedFighter.discipline_records,
              {
                wins: requestedFighter.record_wins,
                losses: requestedFighter.record_losses,
                draws: requestedFighter.record_draws,
              },
            ),
            mediaLinks: mediaDraftFromLinks(requestedFighter.media_links),
          });
          window.setTimeout(() => {
            document.getElementById(`manual-fighter-${requestedFighter.id}`)?.scrollIntoView({
              behavior: 'smooth',
              block: 'center',
            });
          }, 0);
        }
      }
    });
  }, [creatorId]);

  useEffect(() => () => {
    if (photoPreview) URL.revokeObjectURL(photoPreview);
  }, [photoPreview]);

  const resetForm = () => {
    setName(''); setNickname(''); setDisciplines([]);
    setWins('0'); setLosses('0'); setDraws('0');
    setDisciplineRecordDraft({});
    setMediaDraft([]);
    setPhone(''); setEmail(''); setCity(''); setStateField(''); setCurrentCountry(''); setNationality(''); setGym(defaultGymName); setInstagram('');
    setLevel('amateur'); setNotes(''); setPhotoFile(null); setPhotoPreview(null); setBio('');
    setIsAvailable(true); setIsPublic(true); setDateOfBirth(''); setGenderDivision(''); setExactWeight(''); setHeightCm('');
    setAvailableToTravelInternationally(false);
    setRequestedWeight(''); setMinimumWeight(''); setMaximumWeight(''); setSkillRating(''); setRulesets('');
    setKoWins('0'); setTkoWins('0'); setKoLosses('0'); setTkoLosses('0'); setAvailableFrom(''); setAvailableTo('');
    setLastFightAt(''); setLastKoLossAt(''); setRestrictions(''); setError(null);
  };

  const handleAdd = async () => {
    if (!name.trim()) { setError(t('fighters.rosterManager.errors.nameRequired')); return; }
    if (!currentCountry) { setError(t('fighters.rosterManager.errors.countryRequired')); return; }
    if (!isValidSocialMediaIdentifier('instagram', instagram)) {
      setError(t('fighters.rosterManager.errors.invalidInstagram'));
      return;
    }
    if (mediaDraft.some((item) => (item.title.trim() || item.url.trim()) && !isValidFighterMediaUrl(item.url))) {
      setError(t('fighters.media.invalidUrl'));
      return;
    }
    setSaving(true);
    setError(null);

    const recordRows = disciplineRecordRows(disciplines, disciplineRecordDraft, {
      wins: parseInt(wins) || 0,
      losses: parseInt(losses) || 0,
      draws: parseInt(draws) || 0,
    });
    const primaryRecord = primaryDisciplineRecord(disciplines, disciplineRecordDraft, {
      wins: parseInt(wins) || 0,
      losses: parseInt(losses) || 0,
      draws: parseInt(draws) || 0,
    });

    let uploadedPhoto: { url: string; key: string } | null = null;
    if (photoFile) {
      const uploadResult = await uploadFile(photoFile, 'fighter-photos');
      if (uploadResult.error || !uploadResult.data) {
        setSaving(false);
        setError(t('fighters.rosterManager.errors.uploadPhoto', { error: uploadResult.error ?? t('fighters.rosterManager.errors.tryAgain') }));
        return;
      }
      uploadedPhoto = uploadResult.data;
    }

    const { data, error: err } = await manualFighterService.add(creatorId, {
      full_name: name.trim(),
      nickname: nickname.trim() || null,
      weight_class: null,
      disciplines,
      discipline: disciplines[0] ?? null,
      record_wins: primaryRecord.wins,
      record_losses: primaryRecord.losses,
      record_draws: primaryRecord.draws,
      phone: phone.trim() || null,
      email: email.trim() || null,
      city: city.trim() || null,
      gym_name: gym.trim() || null,
      instagram: normalizeSocialMediaIdentifier(instagram),
      experience_level: level,
      notes: notes.trim() || null,
      photo_url: uploadedPhoto?.url ?? null,
      profile_photos: uploadedPhoto ? [uploadedPhoto.url] : [],
      bio: bio.trim().slice(0, FIGHTER_BIO_MAX_LENGTH) || null,
      height_cm: heightCm ? Number(heightCm) : null,
      reach_cm: null,
      state: state.trim() || null,
      country_code: currentCountry,
      country: getCountryName(currentCountry, 'en') || currentCountry,
      nationalities: nationality ? [nationality] : [],
      is_available: isAvailable,
      is_public: isPublic,
      date_of_birth: dateOfBirth || null,
      gender_division: genderDivision.trim() || null,
      exact_weight: exactWeight ? Number(exactWeight) : null,
      requested_weight_kg: requestedWeight ? Number(requestedWeight) : null,
      acceptable_weight_min_kg: minimumWeight ? Number(minimumWeight) : null,
      acceptable_weight_max_kg: maximumWeight ? Number(maximumWeight) : null,
      skill_rating: skillRating ? Number(skillRating) : null,
      preferred_rulesets: rulesets.split(',').map((value) => value.trim()).filter(Boolean),
      ko_wins: Number(koWins) || 0,
      tko_wins: Number(tkoWins) || 0,
      ko_losses: Number(koLosses) || 0,
      tko_losses: Number(tkoLosses) || 0,
      available_from: availableFrom || null,
      available_to: availableTo || null,
      last_fight_at: lastFightAt || null,
      last_ko_loss_at: lastKoLossAt || null,
      special_restrictions: restrictions.split(',').map((value) => value.trim()).filter(Boolean),
    });

    if (err) {
      setSaving(false);
      if (uploadedPhoto) await deleteFile(uploadedPhoto.key);
      console.error('Manual fighter insert failed:', err);
      setError(t('fighters.rosterManager.errors.addFighter', { error: err }));
    } else if (data) {
      const disciplineRecordResult = await manualFighterService.replaceDisciplineRecords(data.id, recordRows);
      if (disciplineRecordResult.error) {
        await manualFighterService.remove(data.id);
        if (uploadedPhoto) await deleteFile(uploadedPhoto.key);
        setSaving(false);
        setError(t('fighters.rosterManager.errors.recordSave', { error: disciplineRecordResult.error }));
        return;
      }
      const mediaResult = await manualFighterService.replaceMediaLinks(data.id, mediaRowsFromDraft(mediaDraft));
      if (mediaResult.error) {
        await manualFighterService.remove(data.id);
        if (uploadedPhoto) await deleteFile(uploadedPhoto.key);
        setSaving(false);
        setError(t('fighters.media.saveError'));
        return;
      }
      const travelResult = await manualFighterService.updateTravelPreference(
        data.id,
        availableToTravelInternationally,
      );
      if (travelResult.error) {
        await manualFighterService.remove(data.id);
        if (uploadedPhoto) await deleteFile(uploadedPhoto.key);
        setSaving(false);
        setError(t('fighters.rosterManager.travelSaveError'));
        return;
      }

      const savedFighter = {
        ...data,
        discipline_records: disciplineRecordResult.data ?? [],
        media_links: mediaResult.data ?? [],
        available_to_travel_internationally: availableToTravelInternationally,
      };
      const bioTranslationResult = await syncFighterBioTranslations(
        { manualFighterId: data.id },
        data.bio,
      );
      setSaving(false);
      setManualFighters((prev) => [savedFighter, ...prev]);
      setInstagramDrafts((current) => ({ ...current, [data.id]: data.instagram ?? '' }));
      setCountryDrafts((current) => ({ ...current, [data.id]: data.country_code ?? '' }));
      resetForm();
      setShowForm(false);
      if (bioTranslationResult.error) {
        setError(t('fighters.rosterManager.errors.bioTranslationSave'));
      }
    }
  };

  const saveTravelPreference = async (fighterId: string, value: boolean) => {
    setSavingTravelId(fighterId);
    setError(null);
    const result = await manualFighterService.updateTravelPreference(fighterId, value);
    setSavingTravelId(null);
    if (result.error) {
      setError(t('fighters.rosterManager.travelSaveError'));
      return;
    }
    setManualFighters((current) => current.map((fighter) => (
      fighter.id === fighterId
        ? { ...fighter, available_to_travel_internationally: value }
        : fighter
    )));
  };

  const saveFighterCountry = async (fighterId: string) => {
    const countryCode = countryDrafts[fighterId]?.trim().toUpperCase() ?? '';
    if (!countryCode) {
      setError(t('fighters.rosterManager.errors.countryRequired'));
      return;
    }
    setSavingCountryId(fighterId);
    setError(null);
    const { data, error: updateError } = await manualFighterService.update(fighterId, {
      country_code: countryCode,
      country: getCountryName(countryCode, 'en') || countryCode,
    });
    setSavingCountryId(null);
    if (updateError || !data) {
      setError(t('fighters.rosterManager.errors.countrySave', { error: updateError ?? t('fighters.rosterManager.errors.tryAgain') }));
      return;
    }
    setManualFighters((current) => current.map((fighter) => fighter.id === fighterId ? data : fighter));
  };

  const selectPhoto = (file: File | null) => {
    if (!file) return;
    if (!ACCEPTED_PHOTO_TYPES.split(',').includes(file.type)) {
      setError(t('fighters.rosterManager.errors.photoType'));
      return;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      setError(t('fighters.rosterManager.errors.photoSize'));
      return;
    }
    if (photoPreview) URL.revokeObjectURL(photoPreview);
    setPhotoFile(file);
    setPhotoPreview(URL.createObjectURL(file));
    setError(null);
  };

  const updateFighterPhotoGallery = async (fighterId: string, photos: string[]) => {
    if (photos.length === 0) return false;
    setUploadingPhotoId(fighterId);
    setError(null);
    const updateResult = await manualFighterService.update(fighterId, {
      photo_url: photos[0],
      profile_photos: photos,
    });
    setUploadingPhotoId(null);
    if (updateResult.error || !updateResult.data) {
      setError(t('fighters.photoGallery.saveError'));
      return false;
    }
    setManualFighters((current) => current.map((fighter) => (
      fighter.id === fighterId
        ? { ...fighter, ...updateResult.data!, profile_photos: photos }
        : fighter
    )));
    return true;
  };

  const addFighterPhoto = async (fighterId: string, file: File | null) => {
    if (!file) return;
    if (!ACCEPTED_PHOTO_TYPES.split(',').includes(file.type) || file.size > MAX_PHOTO_BYTES) {
      setError(file.size > MAX_PHOTO_BYTES
        ? t('fighters.rosterManager.errors.photoSize')
        : t('fighters.rosterManager.errors.photoType'));
      return;
    }

    const fighter = manualFighters.find((item) => item.id === fighterId);
    if (!fighter) return;
    const photos = normalizeFighterPhotos(fighter.photo_url, fighter.profile_photos);
    if (photos.length >= MAX_FIGHTER_PROFILE_PHOTOS) {
      setError(t('fighters.photoGallery.limitReached', { maximum: MAX_FIGHTER_PROFILE_PHOTOS }));
      return;
    }

    setUploadingPhotoId(fighterId);
    setError(null);
    const uploadResult = await uploadFile(file, 'fighter-photos');
    if (uploadResult.error || !uploadResult.data) {
      setUploadingPhotoId(null);
      setError(t('fighters.rosterManager.errors.uploadPhoto', { error: uploadResult.error ?? t('fighters.rosterManager.errors.tryAgain') }));
      return;
    }

    const nextPhotos = normalizeFighterPhotos(fighter.photo_url, [...photos, uploadResult.data.url]);
    const saved = await updateFighterPhotoGallery(fighterId, nextPhotos);
    if (!saved) {
      await deleteFile(uploadResult.data.key);
      return;
    }
  };

  const setPrimaryFighterPhoto = async (fighterId: string, photo: string) => {
    const fighter = manualFighters.find((item) => item.id === fighterId);
    if (!fighter) return;
    const photos = normalizeFighterPhotos(fighter.photo_url, fighter.profile_photos);
    await updateFighterPhotoGallery(fighterId, [photo, ...photos.filter((item) => item !== photo)]);
  };

  const removeFighterPhoto = async (fighterId: string, photo: string) => {
    const fighter = manualFighters.find((item) => item.id === fighterId);
    if (!fighter) return;
    const photos = normalizeFighterPhotos(fighter.photo_url, fighter.profile_photos);
    if (photos.length <= 1) {
      setError(t('fighters.photoGallery.keepOne'));
      return;
    }
    await updateFighterPhotoGallery(fighterId, photos.filter((item) => item !== photo));
  };

  const saveFighterInstagram = async (fighterId: string) => {
    const value = instagramDrafts[fighterId] ?? '';
    if (!isValidSocialMediaIdentifier('instagram', value)) {
      setError(t('fighters.rosterManager.errors.invalidInstagram'));
      return;
    }

    setSavingInstagramId(fighterId);
    setError(null);
    const result = await manualFighterService.update(fighterId, {
      instagram: normalizeSocialMediaIdentifier(value),
    });
    setSavingInstagramId(null);

    if (result.error || !result.data) {
      setError(t('fighters.rosterManager.errors.instagramSave', { error: result.error ?? t('fighters.rosterManager.errors.tryAgain') }));
      return;
    }

    setManualFighters((current) => current.map((fighter) => (
      fighter.id === fighterId ? result.data! : fighter
    )));
    setInstagramDrafts((current) => ({
      ...current,
      [fighterId]: result.data!.instagram ?? '',
    }));
  };

  function beginRequiredProfileEdit(fighter: ManualFighter) {
    setEditingFighterId(fighter.id);
    setRequiredProfileDraft({
      fullName: fighter.full_name,
      exactWeight: fighter.exact_weight != null ? String(fighter.exact_weight) : '',
      disciplines: normalizeDisciplineList(fighter.disciplines, fighter.discipline),
      countryCode: fighter.country_code ?? '',
      nationality: fighter.nationalities?.[0] ?? '',
      gymName: fighter.gym_name ?? '',
      instagram: fighter.instagram ?? '',
      disciplineRecords: buildDisciplineRecordDraft(
        normalizeDisciplineList(fighter.disciplines, fighter.discipline),
        fighter.discipline_records,
        {
          wins: fighter.record_wins,
          losses: fighter.record_losses,
          draws: fighter.record_draws,
        },
      ),
      mediaLinks: mediaDraftFromLinks(fighter.media_links),
    });
    setError(null);
  }

  const saveRequiredProfile = async (fighterId: string) => {
    if (!requiredProfileDraft?.fullName.trim()) {
      setError(t('fighters.rosterManager.errors.nameRequired'));
      return;
    }
    if (requiredProfileDraft.instagram && !isValidSocialMediaIdentifier('instagram', requiredProfileDraft.instagram)) {
      setError(t('fighters.rosterManager.errors.invalidInstagram'));
      return;
    }
    if (requiredProfileDraft.mediaLinks.some((item) =>
      (item.title.trim() || item.url.trim()) && !isValidFighterMediaUrl(item.url)
    )) {
      setError(t('fighters.media.invalidUrl'));
      return;
    }

    setSavingRequiredProfileId(fighterId);
    setError(null);
    const fighter = manualFighters.find((item) => item.id === fighterId);
    const recordFallback = {
      wins: fighter?.record_wins ?? 0,
      losses: fighter?.record_losses ?? 0,
      draws: fighter?.record_draws ?? 0,
    };
    const recordRows = disciplineRecordRows(
      requiredProfileDraft.disciplines,
      requiredProfileDraft.disciplineRecords,
      recordFallback,
    );
    const primaryRecord = primaryDisciplineRecord(
      requiredProfileDraft.disciplines,
      requiredProfileDraft.disciplineRecords,
      recordFallback,
    );
    const result = await manualFighterService.update(fighterId, {
      full_name: requiredProfileDraft.fullName.trim(),
      exact_weight: requiredProfileDraft.exactWeight ? Number(requiredProfileDraft.exactWeight) : null,
      disciplines: requiredProfileDraft.disciplines,
      discipline: requiredProfileDraft.disciplines[0] ?? null,
      country_code: requiredProfileDraft.countryCode || null,
      country: requiredProfileDraft.countryCode
        ? getCountryName(requiredProfileDraft.countryCode, 'en') || requiredProfileDraft.countryCode
        : null,
      nationalities: requiredProfileDraft.nationality ? [requiredProfileDraft.nationality] : [],
      gym_name: requiredProfileDraft.gymName.trim() || null,
      instagram: normalizeSocialMediaIdentifier(requiredProfileDraft.instagram),
      record_wins: primaryRecord.wins,
      record_losses: primaryRecord.losses,
      record_draws: primaryRecord.draws,
    });

    if (result.error || !result.data) {
      setSavingRequiredProfileId(null);
      setError(t('fighters.rosterManager.errors.profileSave', { error: result.error ?? t('fighters.rosterManager.errors.tryAgain') }));
      return;
    }

    const disciplineRecordResult = await manualFighterService.replaceDisciplineRecords(fighterId, recordRows);
    if (disciplineRecordResult.error) {
      setSavingRequiredProfileId(null);
      setError(t('fighters.rosterManager.errors.recordSave', { error: disciplineRecordResult.error }));
      return;
    }
    const mediaResult = await manualFighterService.replaceMediaLinks(
      fighterId,
      mediaRowsFromDraft(requiredProfileDraft.mediaLinks),
    );
    if (mediaResult.error) {
      setSavingRequiredProfileId(null);
      setError(t('fighters.media.saveError'));
      return;
    }
    setSavingRequiredProfileId(null);

    const savedFighter = {
      ...fighter,
      ...result.data,
      discipline_records: disciplineRecordResult.data ?? [],
      media_links: mediaResult.data ?? [],
    };
    setManualFighters((current) => current.map((item) => item.id === fighterId ? savedFighter : item));
    setInstagramDrafts((current) => ({ ...current, [fighterId]: result.data!.instagram ?? '' }));
    setCountryDrafts((current) => ({ ...current, [fighterId]: result.data!.country_code ?? '' }));
    setEditingFighterId(null);
    setRequiredProfileDraft(null);
  };

  const handleRemove = async (id: string) => {
    setRemoving(id);
    await manualFighterService.remove(id);
    setManualFighters((prev) => prev.filter((f) => f.id !== id));
    setRemoving(null);
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <p className="text-xs font-bold tracking-widest uppercase" style={{ color: '#C0001E' }}>
          {resolvedSectionLabel} ({manualFighters.length})
        </p>
        <button
          onClick={() => { setShowForm(!showForm); resetForm(); }}
          className="px-4 py-2 text-xs font-bold tracking-widest uppercase text-white transition-colors"
          style={{ background: showForm ? '#5A5A5A' : '#C0001E' }}
        >
          {showForm ? t('fighters.rosterManager.cancel') : t('fighters.rosterManager.addFighter')}
        </button>
      </div>
      <p className="text-xs text-zinc-400 mb-4">{resolvedDescription}</p>
      <p className="mb-4 border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900">
        {t('fighters.rosterManager.publicProfileRule')}
      </p>

      {showForm && (
        <div className="border border-zinc-200 p-6 mb-6 space-y-4">
          <p className="text-xs font-bold tracking-widest uppercase mb-2" style={{ color: '#5A5A5A' }}>{t('fighters.rosterManager.newFighter')}</p>
          {error && <p className="text-xs text-red-600">{error}</p>}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold tracking-widest uppercase mb-1" style={{ color: '#5A5A5A' }}>{t('fighters.rosterManager.fields.fullName')}</label>
              <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder={t('fighters.rosterManager.placeholders.fighterName')}
                className="w-full border border-zinc-300 px-3 py-2 text-zinc-900 text-sm focus:outline-none focus:ring-1 focus:ring-zinc-900" />
            </div>
            <div>
              <label className="block text-xs font-bold tracking-widest uppercase mb-1" style={{ color: '#5A5A5A' }}>{t('fighters.rosterManager.fields.nickname')}</label>
              <input type="text" value={nickname} onChange={(e) => setNickname(e.target.value)} placeholder={t('fighters.rosterManager.placeholders.nickname')}
                className="w-full border border-zinc-300 px-3 py-2 text-zinc-900 text-sm focus:outline-none focus:ring-1 focus:ring-zinc-900" />
            </div>
          </div>

          <fieldset>
            <legend className="mb-2 block text-xs font-bold uppercase tracking-widest text-zinc-600">{t('fighters.rosterManager.fields.disciplines')}</legend>
            <div className="flex flex-wrap gap-2">
              {DISCIPLINE_OPTIONS.map((discipline) => {
                const selected = disciplines.includes(discipline);
                return (
                  <button
                    key={discipline}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setDisciplines((current) => selected
                      ? current.filter((item) => item !== discipline)
                      : [...current, discipline])}
                    className={`min-h-10 border px-3 py-2 text-xs font-bold uppercase tracking-wide transition-colors ${selected
                      ? 'border-[#C0001E] bg-[#C0001E] text-white'
                      : 'border-zinc-300 bg-white text-zinc-700 hover:border-zinc-500'}`}
                  >
                    {discipline}
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-xs text-zinc-500">{t('fighters.rosterManager.disciplinesHelp')}</p>
          </fieldset>

          <DisciplineRecordEditor
            disciplines={disciplines}
            value={disciplineRecordDraft}
            onChange={setDisciplineRecordDraft}
          />

          <FighterMediaEditor value={mediaDraft} onChange={setMediaDraft} />

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <RosterInput label={t('fighters.rosterManager.fields.dateOfBirth')} type="date" value={dateOfBirth} onChange={setDateOfBirth} />
            <GenderDivisionCheckboxes value={genderDivision} onChange={setGenderDivision} />
            <RosterInput label={t('fighters.rosterManager.fields.skillRating')} type="number" value={skillRating} onChange={setSkillRating} />
          </div>

          <div>
            <p className="mb-2 text-xs font-bold uppercase tracking-widest text-zinc-600">{t('fighters.rosterManager.matchmakingWeights')}</p>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <RosterInput label={t('fighters.rosterManager.fields.actualWeight')} type="number" value={exactWeight} onChange={setExactWeight} />
              <RosterInput label={t('fighters.rosterManager.fields.height')} type="number" value={heightCm} onChange={setHeightCm} />
              <RosterInput label={t('fighters.rosterManager.fields.requestedWeight')} type="number" value={requestedWeight} onChange={setRequestedWeight} />
              <RosterInput label={t('fighters.rosterManager.fields.minimumWeight')} type="number" value={minimumWeight} onChange={setMinimumWeight} />
              <RosterInput label={t('fighters.rosterManager.fields.maximumWeight')} type="number" value={maximumWeight} onChange={setMaximumWeight} />
            </div>
          </div>

          <label className="flex min-h-12 cursor-pointer items-center gap-3 border border-zinc-300 px-4 py-3 text-sm font-semibold text-zinc-700">
            <input
              type="checkbox"
              checked={availableToTravelInternationally}
              onChange={(event) => setAvailableToTravelInternationally(event.target.checked)}
              className="h-5 w-5 accent-[#C0001E]"
            />
            <span>{t('fighters.rosterManager.willingToTravel')}</span>
          </label>

          <div>
            <p className="mb-2 text-xs font-bold uppercase tracking-widest text-zinc-600">{t('fighters.rosterManager.knockoutRecord')}</p>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <RosterInput label={t('fighters.rosterManager.fields.koWins')} type="number" value={koWins} onChange={setKoWins} />
              <RosterInput label={t('fighters.rosterManager.fields.tkoWins')} type="number" value={tkoWins} onChange={setTkoWins} />
              <RosterInput label={t('fighters.rosterManager.fields.koLosses')} type="number" value={koLosses} onChange={setKoLosses} />
              <RosterInput label={t('fighters.rosterManager.fields.tkoLosses')} type="number" value={tkoLosses} onChange={setTkoLosses} />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <RosterInput label={t('fighters.rosterManager.fields.rulesets')} value={rulesets} onChange={setRulesets} />
            <RosterInput label={t('fighters.rosterManager.fields.privateRestrictions')} value={restrictions} onChange={setRestrictions} />
            <RosterInput label={t('fighters.rosterManager.fields.availableFrom')} type="date" value={availableFrom} onChange={setAvailableFrom} />
            <RosterInput label={t('fighters.rosterManager.fields.availableTo')} type="date" value={availableTo} onChange={setAvailableTo} />
            <RosterInput label={t('fighters.rosterManager.fields.lastFight')} type="date" value={lastFightAt} onChange={setLastFightAt} />
            <RosterInput label={t('fighters.rosterManager.fields.lastKoLoss')} type="date" value={lastKoLossAt} onChange={setLastKoLossAt} />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold tracking-widest uppercase mb-1" style={{ color: '#5A5A5A' }}>{t('fighters.rosterManager.fields.privatePhone')}</label>
              <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+52 000 000 0000"
                className="w-full border border-zinc-300 px-3 py-2 text-zinc-900 text-sm focus:outline-none focus:ring-1 focus:ring-zinc-900" />
            </div>
            <div>
              <label className="block text-xs font-bold tracking-widest uppercase mb-1" style={{ color: '#5A5A5A' }}>{t('fighters.rosterManager.fields.privateEmail')}</label>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="email@example.com"
                className="w-full border border-zinc-300 px-3 py-2 text-zinc-900 text-sm focus:outline-none focus:ring-1 focus:ring-zinc-900" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold tracking-widest uppercase mb-1" style={{ color: '#5A5A5A' }}>{t('fighters.rosterManager.fields.city')}</label>
              <input type="text" value={city} onChange={(e) => setCity(e.target.value)} placeholder={t('fighters.rosterManager.fields.city')}
                className="w-full border border-zinc-300 px-3 py-2 text-zinc-900 text-sm focus:outline-none focus:ring-1 focus:ring-zinc-900" />
            </div>
            <div>
              <label className="block text-xs font-bold tracking-widest uppercase mb-1" style={{ color: '#5A5A5A' }}>{t('fighters.rosterManager.fields.state')}</label>
              <input type="text" value={state} onChange={(e) => setStateField(e.target.value)} placeholder={t('fighters.rosterManager.fields.state')}
                className="w-full border border-zinc-300 px-3 py-2 text-zinc-900 text-sm focus:outline-none focus:ring-1 focus:ring-zinc-900" />
            </div>
            <div>
              <label className="block text-xs font-bold tracking-widest uppercase mb-1" style={{ color: '#5A5A5A' }}>{t('fighters.rosterManager.fields.currentCountry')}</label>
              <CountrySearchSelect
                value={currentCountry}
                onChange={setCurrentCountry}
                options={countryOptions}
                placeholder={t('fighters.rosterManager.select')}
                searchPlaceholder={t('fighters.accountProfile.searchCountry')}
                noResultsLabel={t('fighters.accountProfile.noCountryResults')}
                ariaLabel={t('fighters.rosterManager.fields.currentCountry')}
              />
            </div>
            <div>
              <label className="block text-xs font-bold tracking-widest uppercase mb-1" style={{ color: '#5A5A5A' }}>{t('fighters.rosterManager.fields.nationality')}</label>
              <CountrySearchSelect
                value={nationality}
                onChange={setNationality}
                options={countryOptions}
                placeholder={t('fighters.rosterManager.select')}
                searchPlaceholder={t('fighters.accountProfile.searchCountry')}
                noResultsLabel={t('fighters.accountProfile.noCountryResults')}
                ariaLabel={t('fighters.rosterManager.fields.nationality')}
              />
            </div>
            <div>
              <label className="block text-xs font-bold tracking-widest uppercase mb-1" style={{ color: '#5A5A5A' }}>{t('fighters.rosterManager.fields.gym')}</label>
              <input type="text" value={gym} onChange={(e) => setGym(e.target.value)} placeholder={t('fighters.rosterManager.fields.gym')}
                className="w-full border border-zinc-300 px-3 py-2 text-zinc-900 text-sm focus:outline-none focus:ring-1 focus:ring-zinc-900" />
              <p className="mt-1 text-xs text-zinc-400">{t('fighters.rosterManager.gymLatinHelp')}</p>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold uppercase tracking-widest text-zinc-600">{t('fighters.rosterManager.fields.publicInstagram')}</label>
              <input
                type="text"
                value={instagram}
                onChange={(event) => setInstagram(event.target.value)}
                placeholder="@usuario o instagram.com/usuario"
                className="w-full border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:outline-none focus:ring-1 focus:ring-zinc-900"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold tracking-widest uppercase mb-1" style={{ color: '#5A5A5A' }}>{t('fighters.rosterManager.fields.level')}</label>
              <select value={level} onChange={(e) => setLevel(e.target.value as 'amateur' | 'pro')}
                className="w-full border border-zinc-300 px-3 py-2 text-zinc-900 text-sm focus:outline-none focus:ring-1 focus:ring-zinc-900 bg-white">
                <option value="amateur">Amateur</option>
                <option value="pro">Pro</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold tracking-widest uppercase mb-1" style={{ color: '#5A5A5A' }}>{t('fighters.rosterManager.fields.availability')}</label>
              <label className="flex items-center gap-2 cursor-pointer mt-1">
                <input type="checkbox" checked={isAvailable} onChange={(e) => setIsAvailable(e.target.checked)} className="w-4 h-4 accent-[#C0001E]" />
                <span className="text-sm text-zinc-700">{t('fighters.rosterManager.availableForFights')}</span>
              </label>
              <label className="mt-2 flex cursor-pointer items-center gap-2">
                <input type="checkbox" checked={isPublic} onChange={(e) => setIsPublic(e.target.checked)} className="w-4 h-4 accent-[#C0001E]" />
                <span className="text-sm text-zinc-700">{t('fighters.rosterManager.showPublic')}</span>
              </label>
            </div>
          </div>

          <div>
            <label className="mb-2 block text-xs font-bold uppercase tracking-widest text-zinc-600">{t('fighters.rosterManager.fields.photo')}</label>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="relative h-24 w-24 shrink-0 overflow-hidden border border-zinc-300 bg-zinc-100">
                {photoPreview ? (
                  <Image src={photoPreview} alt={t('fighters.rosterManager.photoPreview')} fill className="object-cover" unoptimized />
                ) : (
                  <span className="flex h-full items-center justify-center text-center text-xs text-zinc-400">{t('fighters.profile.noPhoto')}</span>
                )}
              </div>
              <div>
                <label className="inline-flex cursor-pointer items-center border border-zinc-900 bg-zinc-900 px-4 py-2 text-xs font-bold uppercase tracking-widest text-white hover:bg-zinc-700">
                  {photoFile ? t('fighters.rosterManager.changePhoto') : t('fighters.rosterManager.selectPhoto')}
                  <input
                    type="file"
                    accept={ACCEPTED_PHOTO_TYPES}
                    className="sr-only"
                    onChange={(event) => selectPhoto(event.target.files?.[0] ?? null)}
                  />
                </label>
                <p className="mt-2 text-xs text-zinc-500">{t('fighters.rosterManager.photoHelp')}</p>
                {photoFile && <p className="mt-1 text-xs font-medium text-zinc-700">{photoFile.name}</p>}
              </div>
            </div>
          </div>

          <div>
            <div className="mb-1 flex items-end justify-between gap-3">
              <label className="block text-xs font-bold tracking-widest uppercase" style={{ color: '#5A5A5A' }}>{t('fighters.rosterManager.fields.publicBio')}</label>
              <span className="text-[11px] tabular-nums text-zinc-400">{bio.length}/{FIGHTER_BIO_MAX_LENGTH}</span>
            </div>
            <p className="mb-2 text-xs leading-relaxed text-zinc-500">{t('fighters.rosterManager.bioHelp')}</p>
            <textarea value={bio} onChange={(e) => setBio(e.target.value)} maxLength={FIGHTER_BIO_MAX_LENGTH} rows={3} placeholder={t('fighters.rosterManager.placeholders.bio')}
              className="w-full border border-zinc-300 px-3 py-2 text-zinc-900 text-sm focus:outline-none focus:ring-1 focus:ring-zinc-900" />
          </div>

          <div>
            <label className="block text-xs font-bold tracking-widest uppercase mb-1" style={{ color: '#5A5A5A' }}>{t('fighters.rosterManager.fields.privateNotes')}</label>
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder={t('fighters.rosterManager.placeholders.notes')}
              className="w-full border border-zinc-300 px-3 py-2 text-zinc-900 text-sm focus:outline-none focus:ring-1 focus:ring-zinc-900" />
          </div>

          <div className="flex justify-end">
            <button onClick={handleAdd} disabled={saving}
              className="px-6 py-2 text-sm font-bold tracking-wide uppercase text-white disabled:opacity-50"
              style={{ background: saving ? '#9A9A9A' : '#C0001E' }}>
              {saving ? t('fighters.rosterManager.saving') : t('fighters.rosterManager.saveFighter')}
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <p className="text-sm text-zinc-400">{t('fighters.rosterManager.loading')}</p>
      ) : manualFighters.length === 0 && !showForm ? (
        <div className="border border-dashed border-zinc-200 py-10 text-center">
          <p className="text-sm text-zinc-400 mb-3">{t('fighters.rosterManager.empty')}</p>
        </div>
      ) : manualFighters.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {manualFighters.map((f) => (
            <div key={f.id} id={`manual-fighter-${f.id}`} className="border border-zinc-200 p-4 scroll-mt-24">
              <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 flex-1 items-start gap-3">
                <div className="shrink-0">
                  <div className="relative h-16 w-16 overflow-hidden border border-zinc-200 bg-zinc-100">
                    {f.photo_url ? (
                      <Image src={f.photo_url} alt={t('fighters.rosterManager.photoOf', { name: f.full_name })} fill className="object-cover" />
                    ) : (
                      <span className="flex h-full items-center justify-center text-[10px] uppercase text-zinc-400">{t('fighters.profile.noPhoto')}</span>
                    )}
                  </div>
                  <label className="mt-1 block cursor-pointer text-center text-[10px] font-bold uppercase tracking-wide text-[#C0001E] hover:underline">
                    {uploadingPhotoId === f.id ? t('fighters.rosterManager.uploading') : t('fighters.rosterManager.addPhoto')}
                    <input
                      type="file"
                      accept={ACCEPTED_PHOTO_TYPES}
                      className="sr-only"
                      disabled={uploadingPhotoId === f.id}
                      onChange={(event) => {
                        void addFighterPhoto(f.id, event.target.files?.[0] ?? null);
                        event.currentTarget.value = '';
                      }}
                    />
                  </label>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <a href={manualFighterPublicPath(f)} className="text-sm font-bold text-zinc-900 hover:text-[#C0001E] transition-colors">
                      {countryFlagEmoji(f.nationalities?.[0]) && <span className="mr-1" aria-hidden="true">{countryFlagEmoji(f.nationalities?.[0])}</span>}
                      {f.full_name}
                    </a>
                    {f.nickname && <span className="text-xs text-zinc-400">&ldquo;{f.nickname}&rdquo;</span>}
                    <span className="text-xs font-bold uppercase tracking-widest text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.5">Roster</span>
                  </div>
                  <p className="text-xs mt-0.5" style={{ color: '#5A5A5A' }}>
                    {f.exact_weight != null ? `${f.exact_weight} kg` : '—'} · {f.city ?? '—'}
                  </p>
                  <div className="mt-1">
                    <DisciplineRecordSummary
                      disciplines={normalizeDisciplineList(f.disciplines, f.discipline)}
                      records={f.discipline_records}
                      fallback={{ wins: f.record_wins, losses: f.record_losses, draws: f.record_draws }}
                      recordLabel={t('fighters.accountProfile.recordLabel')}
                      variant="compact"
                    />
                  </div>
                  {f.instagram && getSocialMediaHref('instagram', f.instagram) && (
                    <a
                      href={getSocialMediaHref('instagram', f.instagram) ?? undefined}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1 inline-block text-xs font-semibold text-[#C0001E] hover:underline"
                    >
                      Instagram {getSocialMediaDisplayValue(f.instagram)}
                    </a>
                  )}
                  <div className="mt-2 flex max-w-sm gap-2">
                    <input
                      type="text"
                      value={instagramDrafts[f.id] ?? ''}
                      onChange={(event) => setInstagramDrafts((current) => ({
                        ...current,
                        [f.id]: event.target.value,
                      }))}
                      placeholder="Instagram"
                      aria-label={t('fighters.rosterManager.instagramOf', { name: f.full_name })}
                      className="min-w-0 flex-1 border border-zinc-300 px-2 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => void saveFighterInstagram(f.id)}
                      disabled={savingInstagramId === f.id}
                      className="border border-zinc-900 px-2 py-1.5 text-[10px] font-bold uppercase tracking-wide text-zinc-900 disabled:opacity-50"
                    >
                      {savingInstagramId === f.id ? t('fighters.rosterManager.saving') : t('fighters.rosterManager.save')}
                    </button>
                  </div>
                  <div className="mt-2 flex max-w-sm gap-2">
                    <CountrySearchSelect
                      value={countryDrafts[f.id] ?? ''}
                      onChange={(countryCode) => setCountryDrafts((current) => ({ ...current, [f.id]: countryCode }))}
                      options={countryOptions}
                      placeholder={t('fighters.rosterManager.fields.currentCountry')}
                      searchPlaceholder={t('fighters.accountProfile.searchCountry')}
                      noResultsLabel={t('fighters.accountProfile.noCountryResults')}
                      ariaLabel={t('fighters.rosterManager.currentCountryOf', { name: f.full_name })}
                      className="min-w-0 flex-1"
                    />
                    <button
                      type="button"
                      onClick={() => void saveFighterCountry(f.id)}
                      disabled={savingCountryId === f.id}
                      className="border border-zinc-900 px-2 py-1.5 text-[10px] font-bold uppercase tracking-wide text-zinc-900 disabled:opacity-50"
                    >
                      {savingCountryId === f.id ? t('fighters.rosterManager.saving') : t('fighters.rosterManager.save')}
                    </button>
                  </div>
                  <p className="mt-1 text-xs text-zinc-500">{t('fighters.rosterManager.cardStats', { knockouts: f.ko_wins + f.tko_wins, level: f.skill_rating ?? '—' })}</p>
                  <label className="mt-2 flex cursor-pointer items-center gap-2 text-xs font-semibold text-zinc-700">
                    <input
                      type="checkbox"
                      checked={f.available_to_travel_internationally ?? false}
                      disabled={savingTravelId === f.id}
                      onChange={(event) => void saveTravelPreference(f.id, event.target.checked)}
                      className="h-4 w-4 accent-[#C0001E]"
                    />
                    <span>{t('fighters.rosterManager.willingToTravel')}</span>
                  </label>
                  <p className="mt-1 text-xs text-zinc-500">{t('fighters.rosterManager.cardWeight', { requested: f.requested_weight_kg ?? '—', minimum: f.acceptable_weight_min_kg ?? '—', maximum: f.acceptable_weight_max_kg ?? '—' })}</p>
                  <div className="flex gap-2 mt-1.5 flex-wrap">
                    <span className={`text-xs font-bold px-1.5 py-0.5 uppercase tracking-widest ${f.experience_level === 'pro' ? 'bg-[#C0001E] text-white' : 'bg-zinc-100 text-zinc-600'}`}>
                      {f.experience_level === 'pro' ? 'Pro' : 'Amateur'}
                    </span>
                    {normalizeDisciplineList(f.disciplines, f.discipline).map((discipline) => (
                      <span key={discipline} className="bg-zinc-900 px-1.5 py-0.5 text-xs font-bold uppercase tracking-wide text-white">{discipline}</span>
                    ))}
                    <span className={`text-xs font-semibold px-1.5 py-0.5 ${f.is_available ? 'bg-emerald-50 text-emerald-700' : 'bg-zinc-100 text-zinc-500'}`}>
                      {f.is_available ? t('fighters.available') : t('fighters.unavailable')}
                    </span>
                  </div>
                  {f.notes && <p className="text-xs text-zinc-400 mt-1 italic">{f.notes}</p>}
                </div>
              </div>
                <div className="flex flex-shrink-0 flex-col items-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => editingFighterId === f.id
                      ? (setEditingFighterId(null), setRequiredProfileDraft(null))
                      : beginRequiredProfileEdit(f)}
                    className="text-xs font-semibold text-[#C0001E] hover:underline"
                  >
                    {editingFighterId === f.id
                      ? t('fighters.rosterManager.cancelEdit')
                      : t('fighters.rosterManager.editRequiredProfile')}
                  </button>
                  <button onClick={() => handleRemove(f.id)} disabled={removing === f.id}
                    className="text-xs text-zinc-400 hover:text-red-600 disabled:opacity-50 transition-colors">
                    {removing === f.id ? '...' : t('fighters.rosterManager.remove')}
                  </button>
                </div>
              </div>

              {editingFighterId === f.id && requiredProfileDraft && (
                <div className="mt-4 space-y-4 border-t border-zinc-200 pt-4">
                  <p className="text-xs font-bold uppercase tracking-widest text-[#C0001E]">
                    {t('fighters.rosterManager.requiredProfileFields')}
                  </p>
                  <FighterPhotoGalleryEditor
                    photos={normalizeFighterPhotos(f.photo_url, f.profile_photos)}
                    busy={uploadingPhotoId === f.id}
                    onAdd={(file) => addFighterPhoto(f.id, file)}
                    onSetPrimary={(photo) => setPrimaryFighterPhoto(f.id, photo)}
                    onRemove={(photo) => removeFighterPhoto(f.id, photo)}
                  />
                  <div className="grid gap-3 sm:grid-cols-2">
                    <RosterInput
                      label={t('fighters.rosterManager.fields.fullName')}
                      value={requiredProfileDraft.fullName}
                      onChange={(value) => setRequiredProfileDraft((current) => current ? { ...current, fullName: value } : current)}
                    />
                    <RosterInput
                      label={t('fighters.rosterManager.fields.gym')}
                      value={requiredProfileDraft.gymName}
                      onChange={(value) => setRequiredProfileDraft((current) => current ? { ...current, gymName: value } : current)}
                      help={t('fighters.rosterManager.gymLatinHelp')}
                    />
                    <RosterInput
                      label={t('fighters.rosterManager.fields.actualWeight')}
                      value={requiredProfileDraft.exactWeight}
                      onChange={(value) => setRequiredProfileDraft((current) => current ? {
                        ...current,
                        exactWeight: value.replace(/[^0-9.,]/g, '').replace(',', '.'),
                      } : current)}
                    />
                    <RosterInput
                      label={t('fighters.rosterManager.fields.publicInstagram')}
                      value={requiredProfileDraft.instagram}
                      onChange={(value) => setRequiredProfileDraft((current) => current ? { ...current, instagram: value } : current)}
                    />
                    <div>
                      <span className="mb-1 block text-xs text-zinc-500">{t('fighters.rosterManager.fields.currentCountry')}</span>
                      <CountrySearchSelect
                        value={requiredProfileDraft.countryCode}
                        onChange={(countryCode) => setRequiredProfileDraft((current) => current ? { ...current, countryCode } : current)}
                        options={countryOptions}
                        placeholder={t('fighters.rosterManager.select')}
                        searchPlaceholder={t('fighters.accountProfile.searchCountry')}
                        noResultsLabel={t('fighters.accountProfile.noCountryResults')}
                        ariaLabel={t('fighters.rosterManager.fields.currentCountry')}
                      />
                    </div>
                    <div>
                      <span className="mb-1 block text-xs text-zinc-500">{t('fighters.rosterManager.fields.nationality')}</span>
                      <CountrySearchSelect
                        value={requiredProfileDraft.nationality}
                        onChange={(nationality) => setRequiredProfileDraft((current) => current ? { ...current, nationality } : current)}
                        options={countryOptions}
                        placeholder={t('fighters.rosterManager.select')}
                        searchPlaceholder={t('fighters.accountProfile.searchCountry')}
                        noResultsLabel={t('fighters.accountProfile.noCountryResults')}
                        ariaLabel={t('fighters.rosterManager.fields.nationality')}
                      />
                    </div>
                  </div>
                  <fieldset>
                    <legend className="mb-2 text-xs text-zinc-500">{t('fighters.rosterManager.fields.disciplines')}</legend>
                    <div className="flex flex-wrap gap-2">
                      {DISCIPLINE_OPTIONS.map((discipline) => {
                        const selected = requiredProfileDraft.disciplines.includes(discipline);
                        return (
                          <button
                            key={discipline}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => setRequiredProfileDraft((current) => current ? {
                              ...current,
                              disciplines: selected
                                ? current.disciplines.filter((item) => item !== discipline)
                                : [...current.disciplines, discipline],
                            } : current)}
                            className={`border px-2 py-1.5 text-[10px] font-bold uppercase tracking-wide ${selected
                              ? 'border-[#C0001E] bg-[#C0001E] text-white'
                              : 'border-zinc-300 bg-white text-zinc-700'}`}
                          >
                            {discipline}
                          </button>
                        );
                      })}
                    </div>
                  </fieldset>
                  <DisciplineRecordEditor
                    disciplines={requiredProfileDraft.disciplines}
                    value={requiredProfileDraft.disciplineRecords}
                    onChange={(disciplineRecords) => setRequiredProfileDraft((current) => current
                      ? { ...current, disciplineRecords }
                      : current)}
                  />
                  <FighterMediaEditor
                    value={requiredProfileDraft.mediaLinks}
                    onChange={(mediaLinks) => setRequiredProfileDraft((current) => current
                      ? { ...current, mediaLinks }
                      : current)}
                  />
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => void saveRequiredProfile(f.id)}
                      disabled={savingRequiredProfileId === f.id}
                      className="min-h-11 bg-zinc-950 px-5 text-xs font-bold uppercase tracking-widest text-white disabled:opacity-50"
                    >
                      {savingRequiredProfileId === f.id
                        ? t('fighters.rosterManager.saving')
                        : t('fighters.rosterManager.saveProfileChanges')}
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function RosterInput({ label, value, onChange, type = 'text', help }: { label: string; value: string; onChange: (value: string) => void; type?: string; help?: string }) {
  return <label><span className="mb-1 block text-xs text-zinc-500">{label}</span><input type={type} min={type === 'number' ? 0 : undefined} step={type === 'number' ? '0.1' : undefined} value={value} onChange={(event) => onChange(event.target.value)} className="w-full border border-zinc-300 px-3 py-2 text-sm" />{help ? <span className="mt-1 block text-xs text-zinc-400">{help}</span> : null}</label>;
}
