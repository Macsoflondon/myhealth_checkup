-- Two columns and two words, so that a count reads as the provider states it.
--
-- biomarker_count_qualifier: the word a provider puts before its number. Randox
--   says "Up to 150 data points" for Everywoman Complete and "Over 45
--   biomarkers" for Fertility Health. The number alone claims more, or less,
--   than Randox does. Empty when the number is exact.
-- food_count: how many foods a food intolerance test covers. Goodbody Clinic
--   states 200 foods and drinks, London Health Company 286 foods. It is not in
--   biomarker_count because every reader of that column that is live today (the
--   published pages, the assistant tools, the public API) would call it "200
--   biomarkers".
-- measurement_type may also hold 'foods' and 'foods_and_drinks', the two
--   providers' own units.
--
-- No row changes when this runs. The price syncs fill both columns, so this
-- file has to run before they are deployed: a sync reads the columns back.
-- Safe to run twice.
--
-- Undo, after 20261231195100 is undone:
--   update public.provider_tests set measurement_type = 'biomarkers'
--     where measurement_type in ('foods', 'foods_and_drinks');
--   alter table public.provider_tests drop column biomarker_count_qualifier, drop column food_count;
--   and add provider_tests_measurement_type_check again with its first four words.

alter table public.provider_tests
  add column if not exists biomarker_count_qualifier text,
  add column if not exists food_count integer;

alter table public.provider_tests
  drop constraint if exists provider_tests_biomarker_count_qualifier_check,
  drop constraint if exists provider_tests_food_count_check,
  drop constraint if exists provider_tests_measurement_type_check;
alter table public.provider_tests
  add constraint provider_tests_biomarker_count_qualifier_check
    check (biomarker_count_qualifier in ('up to', 'over', 'at least')),
  add constraint provider_tests_food_count_check check (food_count > 0),
  add constraint provider_tests_measurement_type_check
    check (measurement_type in ('biomarkers', 'cancers', 'allergens', 'conditions', 'foods', 'foods_and_drinks'));

comment on column public.provider_tests.biomarker_count_qualifier is
  'The word the provider puts before its number of biomarkers: up to, over or at least. Empty when the number is exact.';
comment on column public.provider_tests.food_count is
  'How many foods a food intolerance test covers, as the provider states it. Never a number of biomarkers.';
