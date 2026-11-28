-- Correct Samokhin Vladyslav's primary discipline and retain public-profile
-- completeness under the platform's Kickboxing weight taxonomy.

UPDATE public.fighters
SET
  disciplines = ARRAY['Kickboxing'],
  weight_class = '57 kg — Pluma'
WHERE slug = 'samokhin-vladyslav';

UPDATE public.fighter_discipline_records
SET
  discipline = 'Kickboxing',
  updated_at = now()
WHERE fighter_id = (
  SELECT id
  FROM public.fighters
  WHERE slug = 'samokhin-vladyslav'
)
AND discipline = 'Low Kick';
