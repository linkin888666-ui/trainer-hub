-- =========================================================
-- 訓練家情報站：Supabase 資料庫結構
-- 使用方式：Supabase 後台 → SQL Editor → New query → 整份貼上 → Run
-- 可以重複執行（已存在的東西會略過或更新）
-- =========================================================

-- ---------- 回報 ----------
create table if not exists public.reports (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null,
  title       text not null check (char_length(title) between 1 and 40),
  note        text not null default '' check (char_length(note) <= 80),
  lat         double precision not null check (lat between -90 and 90),
  lng         double precision not null check (lng between -180 and 180),
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null,
  user_id     uuid not null default auth.uid(),
  confirms    int not null default 0,
  flags       int not null default 0,
  check (expires_at > created_at and expires_at <= created_at + interval '1 day')
);

-- 回報類型：寶可夢出沒、團體戰、田野任務、火箭隊
alter table public.reports drop constraint if exists reports_kind_check;
alter table public.reports add constraint reports_kind_check
  check (kind in ('spawn', 'raid', 'quest', 'rocket'));

create index if not exists reports_kind_idx  on public.reports (kind, expires_at);
create index if not exists reports_alive_idx on public.reports (expires_at);
create index if not exists reports_geo_idx   on public.reports (lat, lng);
create index if not exists reports_user_idx  on public.reports (user_id, created_at);

-- ---------- 投票（每人每則回報只能投一次） ----------
create table if not exists public.votes (
  report_id   uuid not null references public.reports(id) on delete cascade,
  user_id     uuid not null default auth.uid(),
  type        text not null check (type in ('confirm', 'flag')),
  created_at  timestamptz not null default now(),
  primary key (report_id, user_id)
);

-- ---------- 防洗版：每人每小時最多 10 則回報 ----------
create or replace function public.reports_rate_limit()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.reports
      where user_id = new.user_id and created_at > now() - interval '1 hour') >= 10 then
    raise exception '回報太頻繁，請稍後再試';
  end if;
  -- 這些欄位一律由伺服器決定，不接受前端傳入
  new.created_at := now();
  new.confirms := 0;
  new.flags := 0;
  return new;
end $$;

drop trigger if exists reports_rate_limit on public.reports;
create trigger reports_rate_limit before insert on public.reports
  for each row execute function public.reports_rate_limit();

-- ---------- 投票後自動更新計數 ----------
create or replace function public.apply_vote()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.type = 'confirm' then
    update public.reports set confirms = confirms + 1 where id = new.report_id;
  else
    update public.reports set flags = flags + 1 where id = new.report_id;
  end if;
  return new;
end $$;

drop trigger if exists apply_vote on public.votes;
create trigger apply_vote after insert on public.votes
  for each row execute function public.apply_vote();

-- ---------- 權限（Row Level Security） ----------
alter table public.reports enable row level security;
alter table public.votes   enable row level security;

-- 大家都能看到「未過期、未被檢舉下架」的回報
drop policy if exists "read alive reports" on public.reports;
create policy "read alive reports" on public.reports
  for select using (expires_at > now() and flags < 3);

-- 登入（含匿名登入）的人可以新增自己的回報
drop policy if exists "insert own reports" on public.reports;
create policy "insert own reports" on public.reports
  for insert to authenticated with check (user_id = auth.uid());

-- 自己可以刪除自己的回報
drop policy if exists "delete own reports" on public.reports;
create policy "delete own reports" on public.reports
  for delete to authenticated using (user_id = auth.uid());

-- 投票：只能用自己的身分投，不能投自己的回報
-- （輔助函式放在不對外公開的 private schema）
create schema if not exists private;
grant usage on schema private to authenticated;

create or replace function private.is_own_report(rid uuid)
returns boolean language sql security definer set search_path = public stable as $$
  select exists (select 1 from public.reports where id = rid and user_id = auth.uid());
$$;
revoke execute on function private.is_own_report(uuid) from public, anon;
grant execute on function private.is_own_report(uuid) to authenticated;

drop policy if exists "insert own votes" on public.votes;
create policy "insert own votes" on public.votes
  for insert to authenticated with check (
    user_id = auth.uid() and not private.is_own_report(report_id)
  );

-- ---------- 隱私：不對外公開回報者身分 ----------
-- 只開放必要欄位，user_id 不會被別人讀到
revoke all on public.reports from anon, authenticated;
grant select (id, kind, title, note, lat, lng, created_at, expires_at, confirms, flags)
  on public.reports to anon, authenticated;
grant insert (kind, title, note, lat, lng, expires_at) on public.reports to authenticated;
grant delete on public.reports to authenticated;

revoke all on public.votes from anon, authenticated;
grant insert (report_id, type) on public.votes to authenticated;

-- ---------- 自己的回報清單（用來顯示「我的回報」、可刪除） ----------
create or replace function public.my_report_ids()
returns setof uuid language sql security definer set search_path = public stable as $$
  select id from public.reports where user_id = auth.uid() and expires_at > now();
$$;
revoke execute on function public.my_report_ids() from public, anon;
grant execute on function public.my_report_ids() to authenticated;

-- 觸發器函式不需要讓任何人直接呼叫
revoke execute on function public.reports_rate_limit() from public, anon, authenticated;
revoke execute on function public.apply_vote() from public, anon, authenticated;

-- =========================================================
-- 提醒（推播）— 詳細內容見 Supabase migration「alerts_push」
-- 推播伺服器程式在 supabase/functions/alerts/index.ts
-- 需要：pg_net 擴充、private.settings、public.alert_subscriptions、
--       新回報觸發器 private.notify_new_report()
-- =========================================================
