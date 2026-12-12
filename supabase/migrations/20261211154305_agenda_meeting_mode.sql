-- Additive change, based on the live agenda functions inspected 2026-12-11.
-- Apply this migration only, not the historical schema.sql.
begin;
alter table public.agendas
  add column if not exists meeting_mode text not null default 'Offline'
    check (meeting_mode in ('Online', 'Offline', 'Hybrid')),
  add column if not exists meeting_link text not null default ''
    check (length(meeting_link) <= 2048);

create or replace function public.save_saa_agenda_details(
  p_meeting_id bigint, p_mode text, p_link text default '', p_venue text default ''
)
returns void language plpgsql security definer set search_path = ''
as $$
declare m public.meetings%rowtype;
begin
  if auth.uid() is null then raise exception 'Please sign in as the assigned SAA.'; end if;
  select * into m from public.meetings
    where id = p_meeting_id and club_id = public.current_club_id() for share;
  if not found or m.cancelled or m.meeting_date < current_date
    or not exists (select 1 from public.clubs where id = m.club_id and status = 'approved') then
    raise exception 'This meeting is unavailable for editing.';
  end if;
  perform 1 from public.meeting_role_assignments
    where meeting_id = m.id and club_id = m.club_id and role_id = 'saa'
      and status in ('taken', 'auto')
      and lower(taken_by_email) = lower(auth.jwt() ->> 'email') for share;
  if not found then raise exception 'Only the SAA assigned to this meeting can save its logistics.'; end if;
  if p_mode is null or p_mode not in ('Online', 'Offline', 'Hybrid')
    or length(coalesce(p_link, '')) > 2048 or length(coalesce(p_venue, '')) > 500 then
    raise exception 'Choose Online, Offline, or Hybrid; keep the link under 2049 characters and venue under 501.';
  end if;
  if p_mode in ('Online', 'Hybrid') and
    coalesce(btrim(p_link), '') !~* '^https?://[^[:space:]/]+[^[:space:]]*$' then
    raise exception 'Enter a valid http:// or https:// meeting link.';
  end if;
  insert into public.agendas(meeting_id, club_id, date_label, meeting_mode, meeting_link, venue)
    values (m.id, m.club_id, to_char(m.meeting_date, 'FMDay, FMDD Mon'),
      p_mode, btrim(coalesce(p_link, '')), btrim(coalesce(p_venue, '')))
  on conflict (meeting_id) do update set
    meeting_mode = excluded.meeting_mode, meeting_link = excluded.meeting_link,
    venue = excluded.venue, updated_at = clock_timestamp();
end;
$$;
revoke all on function public.save_saa_agenda_details(bigint, text, text, text) from public, anon;
grant execute on function public.save_saa_agenda_details(bigint, text, text, text) to authenticated;

-- Preserve contributions made after the editor loaded when the VPE edits
-- unrelated fields. An explicit VPE header edit still overrides that value.
create or replace function public.save_agenda_draft(p_row jsonb, p_original jsonb)
returns public.agendas language plpgsql set search_path = ''
as $$
declare r public.agendas%rowtype; result public.agendas%rowtype;
begin
  r := jsonb_populate_record(null::public.agendas, p_row);
  insert into public.agendas(meeting_id, club_id, date_label, theme, word_of_day, meaning,
    venue, meeting_mode, meeting_link, others, overall_start_time, overall_end_time,
    items, sent_at, sent_snapshot)
  values (r.meeting_id, r.club_id, r.date_label, r.theme, r.word_of_day, r.meaning,
    r.venue, coalesce(r.meeting_mode, 'Offline'), coalesce(r.meeting_link, ''), r.others,
    r.overall_start_time, r.overall_end_time, coalesce(r.items, '[]'::jsonb), r.sent_at, r.sent_snapshot)
  on conflict(meeting_id) do update set
    theme = case when p_original is null or r.theme is distinct from p_original->>'theme' then r.theme else agendas.theme end,
    word_of_day = case when p_original is null or r.word_of_day is distinct from p_original->>'wordOfDay' then r.word_of_day else agendas.word_of_day end,
    meaning = case when p_original is null or r.meaning is distinct from p_original->>'meaning' then r.meaning else agendas.meaning end,
    venue = case when p_original is null or r.venue is distinct from p_original->>'venue' then r.venue else agendas.venue end,
    meeting_mode = case when not (p_row ? 'meeting_mode') then agendas.meeting_mode
      when p_original is null or r.meeting_mode is distinct from p_original->>'meetingMode' then r.meeting_mode else agendas.meeting_mode end,
    meeting_link = case when not (p_row ? 'meeting_link') then agendas.meeting_link
      when p_original is null or r.meeting_link is distinct from p_original->>'meetingLink' then r.meeting_link else agendas.meeting_link end,
    date_label = r.date_label, others = r.others, overall_start_time = r.overall_start_time,
    overall_end_time = r.overall_end_time, items = r.items, sent_at = r.sent_at,
    sent_snapshot = r.sent_snapshot, updated_at = clock_timestamp()
  returning * into result;
  return result;
end;
$$;
notify pgrst, 'reload schema';
commit;
