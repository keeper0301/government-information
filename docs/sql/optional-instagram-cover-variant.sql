-- Optional, not required for runtime.
-- Cover A/B tags are stored on admin_actions.details.coverVariant.
-- Apply only if operators want the tag on blog_posts as well.

alter table blog_posts
  add column if not exists instagram_cover_variant text;

comment on column blog_posts.instagram_cover_variant is
  'Optional card-news cover variant: benefit | deadline | checklist';
