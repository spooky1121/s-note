-- Private generation / body references. The canonical catalog stays immutable.
-- No grants, public API, inventory writes or changes to vehicle photo priority.
begin;

create table snote_catalog_private.model_images (
  image_sha256 text primary key check (image_sha256 ~ '^[0-9a-f]{64}$'),
  source_name text not null unique check (source_name like '%.webp'),
  manufacturer text not null,
  model_codes text[] not null,
  generation text not null check (length(generation) > 0),
  status text not null check (status in ('matched','conditional','hold')),
  note text not null default '',
  check ((status = 'hold') = (cardinality(model_codes) = 0)),
  check (status = 'matched' or length(note) > 0)
);

-- Keep binaries out of catalog and mapping queries. Only accept the reviewed files.
create table snote_catalog_private.model_image_webp (
  image_sha256 text primary key references snote_catalog_private.model_images,
  webp bytea not null,
  check (octet_length(webp) between 30 and 1048576
    and substring(webp from 1 for 4) = decode('52494646','hex')
    and substring(webp from 9 for 8) = decode('5745425056503858','hex')
    and substring(webp from 25 for 6) = decode('8f0100f90000','hex')
    and encode(sha256(webp),'hex') = image_sha256)
);

create table snote_catalog_private.model_image_entries (
  dataset_version text not null,
  research_id text not null,
  image_sha256 text not null references snote_catalog_private.model_images,
  primary key (dataset_version, research_id),
  foreign key (dataset_version, research_id)
    references snote_catalog_private.catalog_entries(dataset_version, research_id)
    on delete cascade
);
create index model_image_entries_sha_idx on snote_catalog_private.model_image_entries(image_sha256);

alter table snote_catalog_private.model_images enable row level security;
alter table snote_catalog_private.model_image_webp enable row level security;
alter table snote_catalog_private.model_image_entries enable row level security;

-- An exact match is usable only for the active dataset, after its bytes are verified.
create view snote_catalog_private.active_model_images with (security_invoker = true) as
select e.dataset_version, e.research_id, i.image_sha256, i.source_name, i.generation
from snote_catalog_private.active_dataset a
join snote_catalog_private.model_image_entries e using (dataset_version)
join snote_catalog_private.model_images i using (image_sha256)
join snote_catalog_private.model_image_webp w using (image_sha256)
where a.singleton and a.activated_at is not null and i.status = 'matched';

revoke all on snote_catalog_private.model_images, snote_catalog_private.model_image_webp,
  snote_catalog_private.model_image_entries, snote_catalog_private.active_model_images
  from public, anon, authenticated, service_role;
commit;
