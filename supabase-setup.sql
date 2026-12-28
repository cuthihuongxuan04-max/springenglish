-- Spring English: toàn bộ database (tài khoản, lớp học, bài tập, điểm danh, học phí). Chạy lại nhiều lần được, không mất dữ liệu.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ===== Bảng =====
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  role text not null,
  created_at timestamptz not null default now()
);

alter table public.profiles add column if not exists full_name text;
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('teacher', 'assistant', 'student'));

create table if not exists public.classes (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 100),
  code text not null unique,
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- grade: khối lớp THCS, học theo Unit và chuyên đề; để trống là lớp IELTS và lớp khác
alter table public.classes add column if not exists grade smallint check (grade between 6 and 9);
-- deleted_at: lớp nằm trong mục "Lớp đã xóa". Ba hàm is_class_* bên dưới coi như lớp không còn,
-- nên cả lớp ẩn với mọi người, dữ liệu vẫn nguyên để khôi phục được.
alter table public.classes add column if not exists deleted_at timestamptz;

create table if not exists public.class_members (
  class_id uuid not null references public.classes(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (class_id, student_id)
);

create table if not exists public.class_assistants (
  class_id uuid not null references public.classes(id) on delete cascade,
  assistant_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (class_id, assistant_id)
);

-- Mã mời trợ giảng để ở bảng riêng vì học sinh trong lớp đọc được bảng classes
create or replace function private.new_assistant_code()
returns text
language sql volatile
set search_path = ''
as $$
  select upper(substr(gen_random_uuid()::text, 1, 8));
$$;

create table if not exists public.class_assistant_codes (
  class_id uuid primary key references public.classes(id) on delete cascade,
  code text not null unique default private.new_assistant_code()
);
insert into public.class_assistant_codes (class_id)
select id from public.classes
on conflict (class_id) do nothing;

create index if not exists class_assistants_assistant_id_idx on public.class_assistants (assistant_id);
create index if not exists classes_teacher_id_idx on public.classes (teacher_id);
create index if not exists class_members_student_id_idx on public.class_members (student_id);

-- ===== Mã bí mật để đăng ký làm giáo viên =====
-- Schema private không mở ra API nên web và học sinh không đọc được.
-- Chưa đặt mã thì chưa ai đăng ký làm giáo viên được. Đặt hoặc đổi mã trong SQL Editor
-- (đừng ghi mã thật vào file này vì repo GitHub đang công khai):
--   insert into private.app_settings (teacher_code) values ('ma-cua-ban')
--   on conflict (id) do update set teacher_code = excluded.teacher_code;
create table if not exists private.app_settings (
  id boolean primary key default true check (id),
  teacher_code text not null check (char_length(trim(teacher_code)) >= 8)
);
alter table private.app_settings enable row level security;

create or replace function public.check_teacher_code()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  if new.raw_user_meta_data->>'role' = 'teacher' and not exists (
    select 1 from private.app_settings
    where trim(teacher_code) = trim(new.raw_user_meta_data->>'teacher_code')
  ) then
    raise exception 'INVALID_TEACHER_CODE';
  end if;

  -- Không lưu lại mã trong thông tin tài khoản
  new.raw_user_meta_data := new.raw_user_meta_data - 'teacher_code';
  return new;
end;
$$;

drop trigger if exists before_auth_user_created on auth.users;
create trigger before_auth_user_created
  before insert on auth.users
  for each row execute function public.check_teacher_code();

-- ===== Tự tạo profile khi có người đăng ký =====
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, email, role, full_name)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'role', 'student'),
    nullif(left(trim(new.raw_user_meta_data->>'full_name'), 100), '')
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ===== Hàm kiểm tra quyền (security definer để các policy không gọi vòng lẫn nhau) =====
create or replace function public.is_class_teacher(target_class uuid)
returns boolean
language sql stable
security definer set search_path = ''
as $$
  select exists (
    select 1 from public.classes
    where id = target_class and teacher_id = auth.uid() and deleted_at is null
  );
$$;

-- Giáo viên hoặc trợ giảng của lớp. Việc chỉ dành cho giáo viên (học phí, trợ giảng)
-- phải dùng is_class_teacher.
create or replace function public.is_class_staff(target_class uuid)
returns boolean
language sql stable
security definer set search_path = ''
as $$
  select public.is_class_teacher(target_class) or exists (
    select 1 from public.class_assistants a
    join public.classes c on c.id = a.class_id
    where a.class_id = target_class and a.assistant_id = auth.uid() and c.deleted_at is null
  );
$$;

create or replace function public.is_class_member(target_class uuid)
returns boolean
language sql stable
security definer set search_path = ''
as $$
  select exists (
    select 1 from public.class_members m
    join public.classes c on c.id = m.class_id
    where m.class_id = target_class and m.student_id = auth.uid() and c.deleted_at is null
  );
$$;

create or replace function public.is_my_student(target_student uuid)
returns boolean
language sql stable
security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.class_members m
    where m.student_id = target_student and public.is_class_staff(m.class_id)
  );
$$;

create or replace function public.is_my_assistant(target_assistant uuid)
returns boolean
language sql stable
security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.class_assistants a
    where a.assistant_id = target_assistant and public.is_class_teacher(a.class_id)
  );
$$;

-- ===== Tạo lớp và tham gia lớp =====
drop function if exists public.create_class(text);
create or replace function public.create_class(class_name text, p_grade smallint default null)
returns uuid
language plpgsql
security definer set search_path = ''
as $$
declare
  -- Bỏ 0/O, 1/I/L để học sinh không nhập nhầm
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  new_code text;
  new_id uuid;
begin
  if not exists (
    select 1 from public.profiles where id = auth.uid() and role = 'teacher'
  ) then
    raise exception 'NOT_TEACHER';
  end if;

  loop
    select string_agg(substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1), '')
    into new_code
    from generate_series(1, 6);

    insert into public.classes (name, code, teacher_id, grade)
    values (trim(class_name), new_code, auth.uid(), p_grade)
    on conflict (code) do nothing
    returning id into new_id;

    exit when new_id is not null;
  end loop;

  insert into public.class_assistant_codes (class_id) values (new_id);

  return new_id;
end;
$$;

create or replace function public.join_class(class_code text)
returns text
language plpgsql
security definer set search_path = ''
as $$
declare
  found_id uuid;
  found_name text;
begin
  if not exists (
    select 1 from public.profiles where id = auth.uid() and role = 'student'
  ) then
    raise exception 'NOT_STUDENT';
  end if;

  select id, name into found_id, found_name
  from public.classes
  where code = upper(trim(class_code)) and deleted_at is null;

  if found_id is null then
    raise exception 'CLASS_NOT_FOUND';
  end if;

  insert into public.class_members (class_id, student_id)
  values (found_id, auth.uid())
  on conflict do nothing;

  return found_name;
end;
$$;

create or replace function public.join_as_assistant(assistant_code text)
returns text
language plpgsql
security definer set search_path = ''
as $$
declare
  found_id uuid;
begin
  if not exists (
    select 1 from public.profiles where id = auth.uid() and role = 'assistant'
  ) then
    raise exception 'NOT_ASSISTANT';
  end if;

  select k.class_id into found_id
  from public.class_assistant_codes k
  join public.classes c on c.id = k.class_id
  where k.code = upper(trim(assistant_code)) and c.deleted_at is null;

  if found_id is null then
    raise exception 'CLASS_NOT_FOUND';
  end if;

  insert into public.class_assistants (class_id, assistant_id)
  values (found_id, auth.uid())
  on conflict do nothing;

  return (select name from public.classes where id = found_id);
end;
$$;

-- Xóa trợ giảng khỏi lớp và đổi mã, để người bị xóa không vào lại được bằng mã cũ
create or replace function public.remove_assistant(p_class_id uuid, p_assistant_id uuid)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_class_teacher(p_class_id) then
    raise exception 'NOT_CLASS_TEACHER';
  end if;
  update public.class_assistant_codes
  set code = private.new_assistant_code() where class_id = p_class_id;
  delete from public.class_assistants
  where class_id = p_class_id and assistant_id = p_assistant_id;
end;
$$;

-- Học sinh thôi học: chỉ rời lớp. Bài làm, điểm, điểm danh và học phí đã đóng vẫn được giữ,
-- nên em vào lại lớp bằng mã thì thấy đủ như cũ.
create or replace function public.remove_student(p_class_id uuid, p_student_id uuid)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_class_teacher(p_class_id) then
    raise exception 'NOT_CLASS_TEACHER';
  end if;
  delete from public.class_members
  where class_id = p_class_id and student_id = p_student_id;
end;
$$;

-- ===== Đổi tên và xóa lớp, chỉ dành cho giáo viên của lớp =====
create or replace function public.rename_class(p_class_id uuid, p_name text)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_class_teacher(p_class_id) then
    raise exception 'NOT_CLASS_TEACHER';
  end if;
  update public.classes set name = trim(p_name) where id = p_class_id;
end;
$$;

create or replace function public.delete_class(p_class_id uuid)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_class_teacher(p_class_id) then
    raise exception 'NOT_CLASS_TEACHER';
  end if;
  update public.classes set deleted_at = now() where id = p_class_id;
end;
$$;

create or replace function public.deleted_classes()
returns table (id uuid, name text, deleted_at timestamptz, students integer)
language sql stable
security definer set search_path = ''
as $$
  select c.id, c.name, c.deleted_at, (
    select count(*)::integer from public.class_members m where m.class_id = c.id
  )
  from public.classes c
  where c.teacher_id = auth.uid() and c.deleted_at is not null
  order by c.deleted_at desc;
$$;

create or replace function public.restore_class(p_class_id uuid)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  update public.classes set deleted_at = null
  where id = p_class_id and teacher_id = auth.uid() and deleted_at is not null;
  if not found then
    raise exception 'CLASS_NOT_FOUND';
  end if;
end;
$$;

-- File của lớp đã xóa. Phải dọn trước khi xóa hẳn lớp, vì xóa hẳn rồi thì không còn tìm ra nữa.
create or replace function public.deleted_class_files(p_class_id uuid)
returns table (bucket text, path text)
language sql stable
security definer set search_path = ''
as $$
  select o.bucket_id, o.name
  from storage.objects o
  join public.classes c on c.id::text = split_part(o.name, '/', 1)
  where c.id = p_class_id and c.teacher_id = auth.uid() and c.deleted_at is not null
    and o.bucket_id in ('homework', 'recordings', 'videos')
  order by 1, 2;
$$;

-- Xóa hẳn: mất học sinh trong lớp, bài, điểm, điểm danh và học phí của lớp, không lấy lại được
create or replace function public.purge_class(p_class_id uuid)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  delete from public.classes
  where id = p_class_id and teacher_id = auth.uid() and deleted_at is not null;
  if not found then
    raise exception 'CLASS_NOT_FOUND';
  end if;
end;
$$;

-- ===== Phân quyền: chỉ được đọc; mọi thay đổi đi qua các hàm ở trên =====
alter table public.profiles enable row level security;
alter table public.classes enable row level security;
alter table public.class_members enable row level security;
alter table public.class_assistants enable row level security;
alter table public.class_assistant_codes enable row level security;

revoke all on public.profiles, public.classes, public.class_members,
  public.class_assistants, public.class_assistant_codes from anon, authenticated;
grant select on public.profiles, public.classes, public.class_members,
  public.class_assistants, public.class_assistant_codes to authenticated;

revoke execute on function
  public.create_class(text, smallint),
  public.join_class(text),
  public.join_as_assistant(text),
  public.remove_assistant(uuid, uuid),
  public.remove_student(uuid, uuid),
  public.rename_class(uuid, text),
  public.delete_class(uuid),
  public.deleted_classes(),
  public.restore_class(uuid),
  public.deleted_class_files(uuid),
  public.purge_class(uuid),
  public.is_class_teacher(uuid),
  public.is_class_staff(uuid),
  public.is_my_assistant(uuid),
  public.is_class_member(uuid),
  public.is_my_student(uuid)
from public, anon;
grant execute on function
  public.create_class(text, smallint),
  public.join_class(text),
  public.join_as_assistant(text),
  public.remove_assistant(uuid, uuid),
  public.remove_student(uuid, uuid),
  public.rename_class(uuid, text),
  public.delete_class(uuid),
  public.deleted_classes(),
  public.restore_class(uuid),
  public.deleted_class_files(uuid),
  public.purge_class(uuid),
  public.is_class_teacher(uuid),
  public.is_class_staff(uuid),
  public.is_my_assistant(uuid),
  public.is_class_member(uuid),
  public.is_my_student(uuid)
to authenticated;

drop policy if exists "Users can update own profile" on public.profiles;
drop policy if exists "Users can view own profile" on public.profiles;
create policy "Users can view own profile"
  on public.profiles for select to authenticated
  using (id = auth.uid());

drop policy if exists "Teachers can view their students" on public.profiles;
create policy "Teachers can view their students"
  on public.profiles for select to authenticated
  using (public.is_my_student(id));

drop policy if exists "Teachers can view their assistants" on public.profiles;
create policy "Teachers can view their assistants"
  on public.profiles for select to authenticated
  using (public.is_my_assistant(id));

drop policy if exists "Teachers and self can view assistants" on public.class_assistants;
create policy "Teachers and self can view assistants"
  on public.class_assistants for select to authenticated
  using (assistant_id = auth.uid() or public.is_class_teacher(class_id));

drop policy if exists "Teachers can view assistant code" on public.class_assistant_codes;
create policy "Teachers can view assistant code"
  on public.class_assistant_codes for select to authenticated
  using (public.is_class_teacher(class_id));

drop policy if exists "Teachers and members can view class" on public.classes;
create policy "Teachers and members can view class"
  on public.classes for select to authenticated
  using (public.is_class_staff(id) or public.is_class_member(id));

drop policy if exists "Teachers and self can view membership" on public.class_members;
create policy "Teachers and self can view membership"
  on public.class_members for select to authenticated
  using (student_id = auth.uid() or public.is_class_staff(class_id));

-- ===== Quên mật khẩu =====
-- Ghi lại lần xin gần nhất để không ai làm đầy hộp thư của người khác
create table if not exists private.password_resets (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  last_at timestamptz not null default now(),
  day date not null default current_date,
  times integer not null default 1
);
alter table private.password_resets enable row level security;

-- ok: được gửi thư; unknown: email chưa có tài khoản; wait: vừa gửi, hoặc đã gửi quá nhiều trong ngày
create or replace function public.claim_password_reset(p_email text)
returns text
language plpgsql
security definer set search_path = ''
as $$
declare
  target uuid;
begin
  select id into target from public.profiles where lower(email) = lower(trim(p_email)) limit 1;
  if target is null then
    return 'unknown';
  end if;
  insert into private.password_resets as r (user_id) values (target)
  on conflict (user_id) do update
    set last_at = now(), day = current_date,
        times = case when r.day = current_date then r.times + 1 else 1 end
    where r.last_at < now() - interval '2 minutes'
      and (r.day < current_date or r.times < 10);
  return case when found then 'ok' else 'wait' end;
end;
$$;

-- Chỉ máy chủ của web gọi được (bằng khóa bí mật)
revoke execute on function public.claim_password_reset(text) from public, anon, authenticated;
grant execute on function public.claim_password_reset(text) to service_role;

-- ===== Bài tập về nhà =====
create table if not exists public.assignments (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  instructions text not null default '' check (char_length(instructions) <= 10000),
  skill text not null check (skill in ('listening', 'speaking', 'reading', 'writing', 'vocabulary', 'mixed', 'other')),
  due_at timestamptz not null,
  files jsonb not null default '[]',
  created_at timestamptz not null default now()
);

-- Bảng đã tạo từ trước thì thêm kỹ năng Từ vựng
alter table public.assignments drop constraint if exists assignments_skill_check;
alter table public.assignments add constraint assignments_skill_check
  check (skill in ('listening', 'speaking', 'reading', 'writing', 'vocabulary', 'mixed', 'other'));

create table if not exists public.submissions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.assignments(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  content text not null default '' check (char_length(content) <= 10000),
  files jsonb not null default '[]',
  submitted_at timestamptz not null default now(),
  score numeric(3, 1) check (score between 0 and 10),
  feedback text not null default '' check (char_length(feedback) <= 5000),
  graded_at timestamptz,
  unique (assignment_id, student_id)
);

-- Chữa bài viết ngay trên bài.
-- essay_marks: [{"start": 0, "end": 5, "kind": "tense", "note": "went"}], vị trí tính trên content.
-- returned_at: giáo viên đã trả bài, đang chờ em sửa lại. revised_at: lần em sửa gần nhất.
alter table public.submissions add column if not exists essay_marks jsonb not null default '[]';
alter table public.submissions add column if not exists returned_at timestamptz;
alter table public.submissions add column if not exists revised_at timestamptz;

create index if not exists assignments_class_id_idx on public.assignments (class_id);
create index if not exists submissions_student_id_idx on public.submissions (student_id);

create or replace function public.is_assignment_staff(target_assignment uuid)
returns boolean
language sql stable
security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.assignments a
    where a.id = target_assignment and public.is_class_staff(a.class_id)
  );
$$;

-- files có dạng [{"path": "...", "name": "..."}], tối đa 10 file, đúng thư mục được phép
create or replace function private.check_files(files jsonb, folder text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if jsonb_typeof(files) is distinct from 'array' then
    raise exception 'INVALID_FILES';
  end if;
  if jsonb_array_length(files) > 10 or exists (
    select 1 from jsonb_array_elements(files) f
    where not starts_with(coalesce(f->>'path', ''), folder)
      or char_length(coalesce(f->>'name', '')) not between 1 and 200
  ) then
    raise exception 'INVALID_FILES';
  end if;
end;
$$;

-- ===== Phiếu trả lời tự chấm =====
-- questions: [{"section": "Bài 1", "label": "1", "open": false}], học sinh xem được.
-- open = true là câu tra nghĩa: chỉ kiểm tra đã điền chưa, không chấm đúng sai.
alter table public.assignments add column if not exists questions jsonb not null default '[]';
-- answers: ["A", "went", ""], results: [true, false, null], cùng thứ tự với questions
alter table public.submissions add column if not exists answers jsonb;
alter table public.submissions add column if not exists results jsonb;

-- Đáp án để bảng riêng vì học sinh không được xem trước khi hết hạn.
-- answers: [["A"], ["has gone", "have gone"], []], cùng thứ tự với questions
create table if not exists public.assignment_keys (
  assignment_id uuid primary key references public.assignments(id) on delete cascade,
  answers jsonb not null
);

-- Bài làm ngay trên web, đổi từ file Word của giáo viên (src/lib/worksheet.ts):
-- {"blocks": [đoạn văn hoặc bảng], "inputs": [kiểu ô trả lời, cùng thứ tự với questions]}.
-- Học sinh xem được nên không được chứa đáp án. Trống là bài nộp file như cũ.
alter table public.assignments add column if not exists sheet jsonb;

-- Lời giải chi tiết (src/lib/guide.ts). items: một lời giải cho mỗi câu, cùng thứ tự với
-- questions, hoặc trống. script: lời bài nghe, từ trong [ngoặc vuông] là chỗ học sinh phải
-- điền lại khi làm bài nghe dưới 70%. ready: giáo viên đã duyệt, học sinh mới được xem.
create table if not exists public.assignment_guides (
  assignment_id uuid primary key references public.assignments(id) on delete cascade,
  script text not null default '' check (char_length(script) <= 60000),
  items jsonb not null default '[]' check (char_length(items::text) <= 500000),
  ready boolean not null default false,
  updated_at timestamptz not null default now()
);

-- Bài điền lại script của học sinh. Giữ cả script lúc làm vì giáo viên có thể sửa sau đó.
create table if not exists public.script_practices (
  assignment_id uuid not null references public.assignments(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  script text not null,
  answers jsonb not null,
  results jsonb not null,
  submitted_at timestamptz not null default now(),
  primary key (assignment_id, student_id)
);
-- ready_at: lúc giáo viên cho xem lời giải lần đầu. seen_at: lúc em xem hết lời giải.
alter table public.assignment_guides add column if not exists ready_at timestamptz;
alter table public.script_practices add column if not exists seen_at timestamptz;

-- Không phân biệt hoa thường, khoảng trắng thừa, dấu câu cuối, kiểu dấu nháy
-- và dạng viết tắt (don't = do not, we'll = we will)
create or replace function private.normalize_answer(answer text)
returns text
language plpgsql immutable
set search_path = ''
as $$
declare
  result text := translate(lower(normalize(answer, NFC)), '‘’“”–', '''''""-');
begin
  result := regexp_replace(result, '\mwon''t\M', 'will not', 'g');
  result := regexp_replace(result, '\mcan(''t|not)\M', 'can not', 'g');
  result := regexp_replace(result, '(\w)n''t\M', '\1 not', 'g');
  result := regexp_replace(result, '(\w)''re\M', '\1 are', 'g');
  result := regexp_replace(result, '(\w)''ve\M', '\1 have', 'g');
  result := regexp_replace(result, '(\w)''ll\M', '\1 will', 'g');
  result := regexp_replace(result, '\mi''m\M', 'i am', 'g');
  result := regexp_replace(result, '\s+', ' ', 'g');
  return trim(rtrim(trim(result), '.,;:!? '));
end;
$$;

-- p_key: [{"section": "Bài 1", "label": "1", "accepted": ["went"]}], accepted rỗng là câu tra nghĩa
create or replace function private.set_answer_key(p_assignment_id uuid, p_key jsonb)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if jsonb_typeof(p_key) is distinct from 'array' then
    raise exception 'INVALID_KEY';
  end if;
  if jsonb_array_length(p_key) > 300 or exists (
    select 1 from jsonb_array_elements(p_key) q
    where jsonb_typeof(q->'accepted') is distinct from 'array'
      or char_length(coalesce(q->>'label', '')) not between 1 and 20
      or char_length(coalesce(q->>'section', '')) > 200
  ) then
    raise exception 'INVALID_KEY';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_key) q,
      jsonb_array_elements_text(q->'accepted') a
    where private.normalize_answer(a) = '' or char_length(a) > 1000
  ) then
    raise exception 'INVALID_KEY';
  end if;

  -- Đổi câu hỏi thì lời giải cũ không còn khớp
  if (
    select jsonb_path_query_array(questions, '$[*].label') || jsonb_path_query_array(questions, '$[*].section')
    from public.assignments where id = p_assignment_id
  ) is distinct from (
    jsonb_path_query_array(p_key, '$[*].label')
      || (select coalesce(jsonb_agg(coalesce(q->>'section', '') order by n), '[]')
          from jsonb_array_elements(p_key) with ordinality t(q, n))
  ) then
    update public.assignment_guides
    set items = '[]', ready = false, updated_at = now()
    where assignment_id = p_assignment_id;
  end if;

  update public.assignments
  set questions = coalesce((
    select jsonb_agg(jsonb_build_object(
      'section', coalesce(q->>'section', ''),
      'label', q->>'label',
      'open', jsonb_array_length(q->'accepted') = 0
    ) order by n)
    from jsonb_array_elements(p_key) with ordinality t(q, n)
  ), '[]')
  where id = p_assignment_id;

  if p_key = '[]' then
    delete from public.assignment_keys where assignment_id = p_assignment_id;
  else
    insert into public.assignment_keys (assignment_id, answers)
    select p_assignment_id, jsonb_agg(q->'accepted' order by n)
    from jsonb_array_elements(p_key) with ordinality t(q, n)
    on conflict (assignment_id) do update set answers = excluded.answers;
  end if;
end;
$$;

-- Phần trăm chính xác chỉ tính trên câu có đáp án; câu tra nghĩa chỉ tính vào "làm đầy đủ".
-- Phiếu chỉ có câu tra nghĩa thì để giáo viên cho điểm.
create or replace function private.grade_answers(p_submission_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  marks jsonb;
  total integer;
  blank integer;
  keyed integer;
  correct integer;
begin
  select jsonb_agg(m.mark order by m.n), count(*), count(*) filter (where m.given = ''),
    count(m.mark), count(*) filter (where m.mark)
  into marks, total, blank, keyed, correct
  from (
    select t.n, private.normalize_answer(t.answer) as given,
      case when jsonb_array_length(k.answers->(t.n::integer - 1)) > 0 then exists (
        select 1 from jsonb_array_elements_text(k.answers->(t.n::integer - 1)) a
        where private.normalize_answer(a) = private.normalize_answer(t.answer)
      ) end as mark
    from public.submissions s
    join public.assignment_keys k on k.assignment_id = s.assignment_id
    cross join jsonb_array_elements_text(s.answers) with ordinality t(answer, n)
    where s.id = p_submission_id
  ) m;

  update public.submissions set results = marks where id = p_submission_id;
  if keyed > 0 then
    update public.submissions
    set score = round(correct * 10.0 / keyed, 1),
        feedback = case
            when blank = 0 then 'Làm bài đầy đủ'
            else format('Làm %s/%s câu, bỏ trống %s câu', total - blank, total, blank)
          end || format(', chính xác %s%% (đúng %s/%s câu%s).',
            case when correct = keyed then 100
              else least(99, round(correct * 100.0 / keyed)) end,
            correct, keyed, case when keyed < total then ' chấm điểm' else '' end),
        graded_at = now()
    where id = p_submission_id;
  end if;
end;
$$;

-- Bản cũ chưa có phiếu trả lời
drop function if exists public.create_assignment(uuid, text, text, text, timestamptz, jsonb);
drop function if exists public.submit_homework(uuid, text, jsonb);

drop function if exists public.create_assignment(uuid, text, text, text, timestamptz, jsonb, jsonb);
drop function if exists public.create_assignment(uuid, text, text, text, timestamptz, jsonb, jsonb, text);

-- stage: 'pre' làm trước buổi học, 'in' làm trong buổi, 'post' làm sau buổi
alter table public.assignments add column if not exists stage text not null default 'post'
  check (stage in ('pre', 'in', 'post'));

-- Bài làm trên web phải có đúng một ô trả lời cho mỗi câu
create or replace function private.set_sheet(p_assignment_id uuid, p_sheet jsonb)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if p_sheet is not null and (
    jsonb_typeof(p_sheet->'blocks') is distinct from 'array'
    or jsonb_typeof(p_sheet->'inputs') is distinct from 'array'
    or char_length(p_sheet::text) > 500000
  ) then
    raise exception 'INVALID_SHEET';
  end if;
  -- exercises: đề có nhiều bài nghe, bài đọc; số câu các bài cộng lại phải đủ
  if p_sheet ? 'exercises' then
    if jsonb_typeof(p_sheet->'exercises') is distinct from 'array' then
      raise exception 'INVALID_SHEET';
    end if;
    if exists (
      select 1 from jsonb_array_elements(p_sheet->'exercises') e
      where coalesce(e->>'kind', '') not in ('listening', 'reading')
        or coalesce(e->>'questions', '') !~ '^\d{1,3}$'
        or coalesce(e->>'blocks', '') !~ '^\d{1,5}$'
    ) or (
      select coalesce(sum((e->>'questions')::integer), 0)
      from jsonb_array_elements(p_sheet->'exercises') e
    ) <> jsonb_array_length(p_sheet->'inputs') then
      raise exception 'INVALID_SHEET';
    end if;
  end if;
  if p_sheet is not null and not exists (
    select 1 from public.assignments
    where id = p_assignment_id and jsonb_array_length(questions) > 0
      and jsonb_array_length(questions) = jsonb_array_length(p_sheet->'inputs')
  ) then
    raise exception 'INVALID_SHEET';
  end if;
  if p_sheet is distinct from (
    select sheet from public.assignments where id = p_assignment_id
  ) then
    update public.assignment_guides
    set items = '[]', ready = false, updated_at = now()
    where assignment_id = p_assignment_id;
  end if;
  update public.assignments set sheet = p_sheet where id = p_assignment_id;
end;
$$;

create or replace function public.create_assignment(
  p_class_id uuid, p_title text, p_instructions text, p_skill text,
  p_due_at timestamptz, p_files jsonb, p_key jsonb default '[]', p_stage text default 'post',
  p_sheet jsonb default null
)
returns uuid
language plpgsql
security definer set search_path = ''
as $$
declare
  new_id uuid;
begin
  if not public.is_class_staff(p_class_id) then
    raise exception 'NOT_CLASS_STAFF';
  end if;
  perform private.check_files(p_files, p_class_id || '/assignment/');

  insert into public.assignments (class_id, title, instructions, skill, due_at, files, stage)
  values (p_class_id, trim(p_title), trim(p_instructions), p_skill, p_due_at, p_files, p_stage)
  returning id into new_id;
  perform private.set_answer_key(new_id, p_key);
  perform private.set_sheet(new_id, p_sheet);
  return new_id;
end;
$$;

-- Sửa đáp án rồi chấm lại các phiếu đã nộp. Đã có người điền phiếu thì không đổi được số câu.
create or replace function public.save_answer_key(p_assignment_id uuid, p_key jsonb)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  answered boolean;
  old_questions jsonb;
  new_questions jsonb;
begin
  if not public.is_assignment_staff(p_assignment_id) then
    raise exception 'NOT_CLASS_STAFF';
  end if;
  -- Khóa bài lại để không có ai nộp đúng lúc đang đổi đáp án
  select questions into old_questions
  from public.assignments where id = p_assignment_id for update;
  answered := exists (
    select 1 from public.submissions
    where assignment_id = p_assignment_id and answers is not null
  );

  perform private.set_answer_key(p_assignment_id, p_key);

  if answered then
    select questions into new_questions from public.assignments where id = p_assignment_id;
    if jsonb_path_query_array(old_questions, '$[*].label')
        <> jsonb_path_query_array(new_questions, '$[*].label')
      or jsonb_path_query_array(old_questions, '$[*].section')
        <> jsonb_path_query_array(new_questions, '$[*].section') then
      raise exception 'QUESTIONS_CHANGED';
    end if;
    perform private.grade_answers(id) from public.submissions
    where assignment_id = p_assignment_id and answers is not null;
  end if;
end;
$$;

-- Đổi bài làm trên web hoặc đáp án của nó. Đã có người nộp thì chỉ sửa được đáp án,
-- các bài đã nộp được chấm lại theo đáp án mới.
create or replace function public.save_worksheet(
  p_assignment_id uuid, p_sheet jsonb, p_key jsonb
)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  old_sheet jsonb;
begin
  if not public.is_assignment_staff(p_assignment_id) then
    raise exception 'NOT_CLASS_STAFF';
  end if;
  select sheet into old_sheet from public.assignments where id = p_assignment_id for update;
  if p_sheet is distinct from old_sheet and exists (
    select 1 from public.submissions where assignment_id = p_assignment_id
  ) then
    raise exception 'QUESTIONS_CHANGED';
  end if;
  perform public.save_answer_key(p_assignment_id, p_key);
  perform private.set_sheet(p_assignment_id, p_sheet);
end;
$$;

-- Sửa thông tin bài đã giao. Hạn nộp mới phải ở tương lai, còn hạn cũ thì được giữ nguyên.
create or replace function public.update_assignment(
  p_assignment_id uuid, p_title text, p_instructions text, p_skill text, p_stage text,
  p_due_at timestamptz, p_files jsonb
)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  target public.assignments;
begin
  if not public.is_assignment_staff(p_assignment_id) then
    raise exception 'NOT_CLASS_STAFF';
  end if;
  select * into target from public.assignments where id = p_assignment_id for update;
  if p_due_at < now()
    and date_trunc('minute', p_due_at) <> date_trunc('minute', target.due_at) then
    raise exception 'DUE_PAST';
  end if;
  perform private.check_files(p_files, target.class_id || '/assignment/');
  update public.assignments
  set title = trim(p_title), instructions = trim(p_instructions), skill = p_skill,
      stage = p_stage, due_at = p_due_at, files = p_files
  where id = p_assignment_id;
end;
$$;

-- Bài đã có người nộp chỉ xóa được khi giáo viên xác nhận xóa luôn bài làm của học sinh
drop function if exists public.delete_assignment(uuid);
create or replace function public.delete_assignment(
  p_assignment_id uuid, p_with_submissions boolean default false
)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_assignment_staff(p_assignment_id) then
    raise exception 'NOT_CLASS_STAFF';
  end if;
  -- Khóa bài lại để không có ai nộp đúng lúc đang xóa
  perform 1 from public.assignments where id = p_assignment_id for update;
  if not p_with_submissions and exists (
    select 1 from public.submissions where assignment_id = p_assignment_id
  ) then
    raise exception 'HAS_SUBMISSIONS';
  end if;
  delete from public.assignments where id = p_assignment_id;
end;
$$;

-- Nộp lại được đến khi giáo viên chấm. p_files = null nghĩa là giữ nguyên file đã nộp.
-- Bài có phiếu trả lời thì được chấm ngay khi nộp.
create or replace function public.submit_homework(
  p_assignment_id uuid, p_content text, p_files jsonb, p_answers jsonb default null
)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  target_class uuid;
  target_questions jsonb;
  saved public.submissions;
begin
  select class_id, questions into target_class, target_questions
  from public.assignments where id = p_assignment_id for share;
  if target_class is null or not public.is_class_member(target_class) then
    raise exception 'NOT_CLASS_MEMBER';
  end if;
  if p_files is not null then
    perform private.check_files(p_files, target_class || '/submission/' || auth.uid() || '/');
  end if;

  if target_questions = '[]' then
    p_answers := null;
  elsif jsonb_typeof(p_answers) is distinct from 'array' then
    raise exception 'INVALID_ANSWERS';
  elsif jsonb_array_length(p_answers) <> jsonb_array_length(target_questions) or exists (
    select 1 from jsonb_array_elements(p_answers) a
    where jsonb_typeof(a) <> 'string' or char_length(a #>> '{}') > 5000
  ) then
    raise exception 'INVALID_ANSWERS';
  end if;

  insert into public.submissions as s (assignment_id, student_id, content, files, answers)
  values (p_assignment_id, auth.uid(), trim(p_content), coalesce(p_files, '[]'), p_answers)
  on conflict (assignment_id, student_id) do update
    set content = excluded.content,
        answers = excluded.answers,
        files = case when p_files is null then s.files else excluded.files end,
        submitted_at = now()
    where s.graded_at is null
  returning * into saved;

  if saved.id is null then
    raise exception 'ALREADY_GRADED';
  end if;
  if saved.content = '' and saved.files = '[]' and not exists (
    select 1 from jsonb_array_elements_text(saved.answers) a where trim(a) <> ''
  ) then
    raise exception 'EMPTY_SUBMISSION';
  end if;
  if saved.answers is not null then
    perform private.grade_answers(saved.id);
  end if;
end;
$$;

create or replace function public.grade_submission(
  p_submission_id uuid, p_score numeric, p_feedback text
)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if p_score is null then
    raise exception 'INVALID_SCORE';
  end if;
  update public.submissions
  set score = p_score, feedback = trim(p_feedback), graded_at = now()
  where id = p_submission_id and public.is_assignment_staff(assignment_id);
  if not found then
    raise exception 'NOT_CLASS_STAFF';
  end if;
end;
$$;

-- ===== AI chấm thử bài nộp =====
-- Đáp án đọc từ file Word của giáo viên. Học sinh không bao giờ xem được.
create table if not exists public.assignment_ai_keys (
  assignment_id uuid primary key references public.assignments(id) on delete cascade,
  content text not null check (char_length(content) between 1 and 60000)
);

-- Kết quả AI chấm thử, chỉ giáo viên và trợ giảng thấy. Điểm chỉ tới học sinh khi giáo
-- viên bấm lưu. Học sinh nộp lại sau created_at thì kết quả này coi như cũ.
create table if not exists public.submission_ai_grades (
  submission_id uuid primary key references public.submissions(id) on delete cascade,
  result jsonb not null check (char_length(result::text) <= 200000),
  created_at timestamptz not null default now()
);

create or replace function public.save_ai_key(p_assignment_id uuid, p_content text)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_assignment_staff(p_assignment_id) then
    raise exception 'NOT_CLASS_STAFF';
  end if;
  if trim(p_content) = '' then
    delete from public.assignment_ai_keys where assignment_id = p_assignment_id;
  else
    insert into public.assignment_ai_keys (assignment_id, content)
    values (p_assignment_id, trim(p_content))
    on conflict (assignment_id) do update set content = excluded.content;
  end if;
end;
$$;

create or replace function public.save_ai_grade(p_submission_id uuid, p_result jsonb)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.submissions s
    where s.id = p_submission_id and public.is_assignment_staff(s.assignment_id)
  ) then
    raise exception 'NOT_CLASS_STAFF';
  end if;
  insert into public.submission_ai_grades (submission_id, result)
  values (p_submission_id, p_result)
  on conflict (submission_id) do update
    set result = excluded.result, created_at = now();
end;
$$;

alter table public.assignment_ai_keys enable row level security;
alter table public.submission_ai_grades enable row level security;
revoke all on public.assignment_ai_keys, public.submission_ai_grades from anon, authenticated;
grant select on public.assignment_ai_keys, public.submission_ai_grades to authenticated;
revoke execute on function
  public.save_ai_key(uuid, text), public.save_ai_grade(uuid, jsonb)
from public, anon;
grant execute on function
  public.save_ai_key(uuid, text), public.save_ai_grade(uuid, jsonb)
to authenticated;

drop policy if exists "Staff can view ai keys" on public.assignment_ai_keys;
create policy "Staff can view ai keys"
  on public.assignment_ai_keys for select to authenticated
  using (public.is_assignment_staff(assignment_id));

drop policy if exists "Staff can view ai grades" on public.submission_ai_grades;
create policy "Staff can view ai grades"
  on public.submission_ai_grades for select to authenticated
  using (exists (
    select 1 from public.submissions s
    where s.id = submission_id and public.is_assignment_staff(s.assignment_id)
  ));

-- ===== Thông báo chung và tài liệu của lớp =====
create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  content text not null check (char_length(content) between 1 and 3000),
  created_at timestamptz not null default now()
);
create index if not exists announcements_class_id_idx
  on public.announcements (class_id, created_at desc);

-- Mỗi tài liệu có file, hoặc link (Google Drive, YouTube...), hoặc cả hai
create table if not exists public.class_documents (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  link text check (char_length(link) <= 2000 and link ~ '^https?://[^[:space:]]+$'),
  files jsonb not null default '[]',
  created_at timestamptz not null default now()
);
create index if not exists class_documents_class_id_idx
  on public.class_documents (class_id, created_at desc);

create or replace function public.create_announcement(p_class_id uuid, p_content text)
returns uuid
language plpgsql
security definer set search_path = ''
as $$
declare
  new_id uuid;
begin
  if not public.is_class_staff(p_class_id) then
    raise exception 'NOT_CLASS_STAFF';
  end if;
  insert into public.announcements (class_id, content)
  values (p_class_id, trim(p_content)) returning id into new_id;

  insert into public.notifications (user_id, class_id, kind, message, path)
  select student_id, class_id, 'announcement',
    'Thông báo: ' || left(regexp_replace(trim(p_content), '\s+', ' ', 'g'), 150)
      || case when char_length(trim(p_content)) > 150 then '...' else '' end,
    '/student/news?class=' || class_id || '#' || new_id
  from public.class_members where class_id = p_class_id;
  return new_id;
end;
$$;

create or replace function public.delete_announcement(p_id uuid)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  target_class uuid;
begin
  delete from public.announcements
  where id = p_id and public.is_class_staff(class_id)
  returning class_id into target_class;
  if not found then
    raise exception 'NOT_CLASS_STAFF';
  end if;
  delete from public.notifications
  where path = '/student/news?class=' || target_class || '#' || p_id;
end;
$$;

create or replace function public.create_document(
  p_class_id uuid, p_title text, p_link text, p_files jsonb
)
returns uuid
language plpgsql
security definer set search_path = ''
as $$
declare
  new_id uuid;
  clean_link constant text := nullif(trim(p_link), '');
begin
  if not public.is_class_staff(p_class_id) then
    raise exception 'NOT_CLASS_STAFF';
  end if;
  perform private.check_files(p_files, p_class_id || '/document/');
  if clean_link is null and jsonb_array_length(p_files) = 0 then
    raise exception 'EMPTY_DOCUMENT';
  end if;
  insert into public.class_documents (class_id, title, link, files)
  values (p_class_id, trim(p_title), clean_link, p_files) returning id into new_id;

  insert into public.notifications (user_id, class_id, kind, message, path)
  select student_id, class_id, 'new', 'Tài liệu mới: ' || trim(p_title),
    '/student/documents?class=' || class_id || '#' || new_id
  from public.class_members where class_id = p_class_id;
  return new_id;
end;
$$;

create or replace function public.delete_document(p_id uuid)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  target_class uuid;
begin
  delete from public.class_documents
  where id = p_id and public.is_class_staff(class_id)
  returning class_id into target_class;
  if not found then
    raise exception 'NOT_CLASS_STAFF';
  end if;
  delete from public.notifications
  where path = '/student/documents?class=' || target_class || '#' || p_id;
end;
$$;

alter table public.announcements enable row level security;
alter table public.class_documents enable row level security;
revoke all on public.announcements, public.class_documents from anon, authenticated;
grant select on public.announcements, public.class_documents to authenticated;

drop policy if exists "Announcements: class" on public.announcements;
create policy "Announcements: class"
  on public.announcements for select to authenticated
  using (public.is_class_staff(class_id) or public.is_class_member(class_id));
drop policy if exists "Documents: class" on public.class_documents;
create policy "Documents: class"
  on public.class_documents for select to authenticated
  using (public.is_class_staff(class_id) or public.is_class_member(class_id));

revoke execute on function
  public.create_announcement(uuid, text), public.delete_announcement(uuid),
  public.create_document(uuid, text, text, jsonb), public.delete_document(uuid)
from public, anon;
grant execute on function
  public.create_announcement(uuid, text), public.delete_announcement(uuid),
  public.create_document(uuid, text, text, jsonb), public.delete_document(uuid)
to authenticated;

-- ===== Kho file bài tập (riêng tư) =====
-- File của giáo viên:  <lớp>/assignment/<tên>
-- Tài liệu của lớp:    <lớp>/document/<tên>
-- File của học sinh:   <lớp>/submission/<học sinh>/<tên>
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('homework', 'homework', false, 52428800, array[
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif',
  -- Audio bài nghe của giáo viên
  'audio/mpeg', 'audio/mp4', 'audio/aac', 'audio/wav'
])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.can_write_homework_file(path text)
returns boolean
language sql stable
security definer set search_path = ''
as $$
  select exists (
    select 1 from public.classes c
    where c.id::text = split_part(path, '/', 1)
      and (
        (
          split_part(path, '/', 2) in ('assignment', 'document')
          and public.is_class_staff(c.id)
        )
        or (
          split_part(path, '/', 2) = 'submission'
          and split_part(path, '/', 3) = auth.uid()::text
          and public.is_class_member(c.id)
        )
      )
  );
$$;

create or replace function public.can_read_homework_file(path text)
returns boolean
language sql stable
security definer set search_path = ''
as $$
  select public.can_write_homework_file(path) or exists (
    select 1 from public.classes c
    where c.id::text = split_part(path, '/', 1)
      and (
        public.is_class_staff(c.id)
        or (
          split_part(path, '/', 2) in ('assignment', 'document')
          and public.is_class_member(c.id)
        )
      )
  );
$$;

create or replace function public.is_homework_file_used(path text)
returns boolean
language sql stable
security definer set search_path = ''
as $$
  select exists (
    select 1 from public.assignments
    where files @> jsonb_build_array(jsonb_build_object('path', path))
  ) or exists (
    select 1 from public.submissions
    where files @> jsonb_build_array(jsonb_build_object('path', path))
  );
$$;

drop policy if exists "Homework files: read" on storage.objects;
create policy "Homework files: read"
  on storage.objects for select to authenticated
  using (bucket_id = 'homework' and public.can_read_homework_file(name));

drop policy if exists "Homework files: upload" on storage.objects;
create policy "Homework files: upload"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'homework' and public.can_write_homework_file(name));

-- Chỉ dọn được file của mình mà không còn bài nào dùng
drop policy if exists "Homework files: remove unused" on storage.objects;
create policy "Homework files: remove unused"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'homework'
    and public.can_write_homework_file(name)
    and not public.is_homework_file_used(name)
  );

-- ===== Phân quyền bài tập =====
alter table public.assignments enable row level security;
alter table public.submissions enable row level security;

revoke all on public.assignments, public.submissions from anon, authenticated;
grant select on public.assignments, public.submissions to authenticated;

revoke execute on function
  public.is_assignment_staff(uuid),
  public.create_assignment(uuid, text, text, text, timestamptz, jsonb, jsonb, text, jsonb),
  public.save_worksheet(uuid, jsonb, jsonb),
  public.save_answer_key(uuid, jsonb),
  public.update_assignment(uuid, text, text, text, text, timestamptz, jsonb),
  public.delete_assignment(uuid, boolean),
  public.submit_homework(uuid, text, jsonb, jsonb),
  public.grade_submission(uuid, numeric, text),
  public.can_write_homework_file(text),
  public.can_read_homework_file(text),
  public.is_homework_file_used(text)
from public, anon;
grant execute on function
  public.is_assignment_staff(uuid),
  public.create_assignment(uuid, text, text, text, timestamptz, jsonb, jsonb, text, jsonb),
  public.save_worksheet(uuid, jsonb, jsonb),
  public.save_answer_key(uuid, jsonb),
  public.update_assignment(uuid, text, text, text, text, timestamptz, jsonb),
  public.delete_assignment(uuid, boolean),
  public.submit_homework(uuid, text, jsonb, jsonb),
  public.grade_submission(uuid, numeric, text),
  public.can_write_homework_file(text),
  public.can_read_homework_file(text),
  public.is_homework_file_used(text)
to authenticated;

alter table public.assignment_keys enable row level security;
revoke all on public.assignment_keys from anon, authenticated;
grant select on public.assignment_keys to authenticated;

-- ===== Lời giải chi tiết =====
create or replace function public.save_guide(
  p_assignment_id uuid, p_script text, p_items jsonb, p_ready boolean
)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_assignment_staff(p_assignment_id) then
    raise exception 'NOT_CLASS_STAFF';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or (p_items <> '[]' and not exists (
    select 1 from public.assignments
    where id = p_assignment_id
      and jsonb_array_length(questions) = jsonb_array_length(p_items)
  )) then
    raise exception 'INVALID_GUIDE';
  end if;
  insert into public.assignment_guides as g (assignment_id, script, items, ready, ready_at)
  values (p_assignment_id, trim(p_script), p_items, p_ready, case when p_ready then now() end)
  on conflict (assignment_id) do update
    set script = excluded.script, items = excluded.items, ready = excluded.ready,
        ready_at = coalesce(g.ready_at, excluded.ready_at), updated_at = now();

  -- Em đã nộp từ trước mà dưới 70% thì giờ mới biết là còn phải làm tiếp
  insert into public.notifications (user_id, class_id, kind, message, path)
  select s.student_id, a.class_id, 'redo', 'Em cần điền lại script: ' || a.title,
    '/student/homework/' || a.id
  from public.submissions s
  join public.assignments a on a.id = s.assignment_id
  join public.class_members m on m.class_id = a.class_id and m.student_id = s.student_id
  where a.id = p_assignment_id
    and private.homework_state(a.id, s.student_id) in ('script', 'overdue')
    and not exists (
      select 1 from public.script_practices p
      where p.assignment_id = a.id and p.student_id = s.student_id
    )
    and not exists (
      select 1 from public.notifications n
      where n.user_id = s.student_id and n.kind = 'redo'
        and n.path = '/student/homework/' || a.id
    );
end;
$$;

-- Kết quả từng bài nghe, bài đọc trong một bài nộp. listening_no: bài nghe thứ mấy.
-- Đề không chia nhiều bài thì cả đề là một bài.
create or replace function private.exercise_marks(p_assignment_id uuid, p_student_id uuid)
returns table (kind text, listening_no integer, correct integer, keyed integer)
language sql stable
security definer set search_path = ''
as $$
  with target as (
    select a.skill, a.sheet->'exercises' as exercises, coalesce(s.results, '[]') as results
    from public.submissions s
    join public.assignments a on a.id = s.assignment_id
    where s.assignment_id = p_assignment_id and s.student_id = p_student_id
      and s.graded_at is not null
  ), parts as (
    select e.n, e.item->>'kind' as kind, (e.item->>'questions')::integer as size
    from target cross join lateral jsonb_array_elements(target.exercises) with ordinality e(item, n)
    union all
    select 1, target.skill, jsonb_array_length(target.results)
    from target where target.exercises is null
  ), ranges as (
    select parts.*, sum(parts.size) over (order by parts.n) as last,
      count(*) filter (where parts.kind = 'listening') over (order by parts.n) as listening_no
    from parts
  )
  select ranges.kind, ranges.listening_no::integer,
    (count(*) filter (where r.result = 'true'))::integer,
    (count(*) filter (where r.result <> 'null'))::integer
  from ranges cross join target
  left join lateral jsonb_array_elements(target.results) with ordinality r(result, n)
    on r.n > ranges.last - ranges.size and r.n <= ranges.last
  group by ranges.n, ranges.kind, ranges.listening_no
  order by ranges.n;
$$;

-- Bài nghe nào đúng dưới 70% thì phải điền lại script của bài đó rồi mới được xem lời giải.
-- Script các bài nghe nằm chung một chỗ, cách nhau bằng ký tự sang trang. Bài không phải
-- điền lại thì để trống. Trả về null nếu em không phải điền bài nào.
create or replace function private.practice_script(p_assignment_id uuid, p_student_id uuid)
returns text
language sql stable
security definer set search_path = ''
as $$
  with scripts as (
    select t.n, t.script, exists (
      select 1 from private.exercise_marks(p_assignment_id, p_student_id) m
      where m.kind = 'listening' and m.listening_no = t.n and m.correct * 10 < m.keyed * 7
    ) and t.script ~ '\[[^][\n]+\]' as needed
    from public.assignment_guides g
    cross join lateral unnest(string_to_array(g.script, E'\f')) with ordinality t(script, n)
    where g.assignment_id = p_assignment_id and g.ready
  )
  select string_agg(case when needed then script else '' end, E'\f' order by n)
  from scripts having bool_or(needed);
$$;

create or replace function private.needs_script(p_assignment_id uuid, p_student_id uuid)
returns boolean
language sql stable
security definer set search_path = ''
as $$
  select private.practice_script(p_assignment_id, p_student_id) is not null;
$$;

-- Bài gồm cả nghe và đọc: điểm riêng từng kỹ năng để thống kê, submissions(skill_scores)
create or replace function public.skill_scores(submission public.submissions)
returns jsonb
language sql stable
security definer set search_path = ''
as $$
  select jsonb_object_agg(marks.kind, marks.score)
  from (
    select m.kind, round(sum(m.correct) * 10.0 / sum(m.keyed), 1) as score
    from private.exercise_marks(submission.assignment_id, submission.student_id) m
    group by m.kind having sum(m.keyed) > 0
  ) marks
  where exists (
      select 1 from public.assignments
      where id = submission.assignment_id and skill = 'mixed'
    )
    and (submission.student_id = auth.uid()
      or public.is_assignment_staff(submission.assignment_id));
$$;

create or replace function public.script_locked(p_assignment_id uuid)
returns boolean
language sql stable
security definer set search_path = ''
as $$
  select private.needs_script(p_assignment_id, auth.uid()) and not exists (
    select 1 from public.script_practices
    where assignment_id = p_assignment_id and student_id = auth.uid()
  );
$$;

-- Bài đã nộp thì đã tính là hoàn thành chưa. Bài nghe dưới 70% chỉ hoàn thành khi em điền xong
-- script và xem hết lời giải.
--   done: xong đúng hạn        late: xong nhưng muộn
--   script: chưa xong, còn hạn  overdue: chưa xong, đã quá hạn (tính như thiếu bài)
-- Giáo viên cho xem lời giải sát hạn hoặc sau hạn thì em có thêm 24 giờ kể từ lúc đó.
create or replace function private.homework_state(p_assignment_id uuid, p_student_id uuid)
returns text
language sql stable
security definer set search_path = ''
as $$
  select case
    when not private.needs_script(s.assignment_id, s.student_id) then
      case when s.submitted_at > a.due_at then 'late' else 'done' end
    when p.seen_at is null then
      case when now() > finish_by then 'overdue' else 'script' end
    when s.submitted_at > a.due_at or p.seen_at > finish_by then 'late'
    else 'done'
  end
  from public.submissions s
  join public.assignments a on a.id = s.assignment_id
  left join public.assignment_guides g on g.assignment_id = a.id
  left join public.script_practices p
    on p.assignment_id = s.assignment_id and p.student_id = s.student_id
  cross join lateral (
    select greatest(a.due_at, g.ready_at + interval '24 hours') as finish_by
  ) deadline
  where s.assignment_id = p_assignment_id and s.student_id = p_student_id;
$$;

-- Để web đọc kèm bài nộp như một cột: submissions(homework_state)
create or replace function public.homework_state(submission public.submissions)
returns text
language sql stable
security definer set search_path = ''
as $$
  select private.homework_state(submission.assignment_id, submission.student_id)
  where submission.student_id = auth.uid()
    or public.is_assignment_staff(submission.assignment_id);
$$;

-- Em đã xem hết lời giải của bài phải điền lại script
create or replace function public.finish_script_practice(p_assignment_id uuid)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  update public.script_practices set seen_at = coalesce(seen_at, now())
  where assignment_id = p_assignment_id and student_id = auth.uid();
  if not found then
    raise exception 'NO_PRACTICE';
  end if;
end;
$$;

create or replace function public.can_view_guide(p_assignment_id uuid)
returns boolean
language sql stable
security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.submissions s
    join public.assignment_guides g on g.assignment_id = s.assignment_id
    where s.assignment_id = p_assignment_id and s.student_id = auth.uid()
      and s.graded_at is not null and g.ready
  ) and not public.script_locked(p_assignment_id);
$$;

-- Script đã đục lỗ cho học sinh điền lại, trống nếu em không phải làm phần này
create or replace function public.get_script_practice(p_assignment_id uuid)
returns text
language sql stable
security definer set search_path = ''
as $$
  select regexp_replace(
    private.practice_script(p_assignment_id, auth.uid()), '\[[^][\n]+\]', U&'\E000', 'g'
  )
  where public.script_locked(p_assignment_id);
$$;

create or replace function public.submit_script_practice(p_assignment_id uuid, p_answers jsonb)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  target_script text;
  expected text[];
begin
  if not public.script_locked(p_assignment_id) then
    raise exception 'NOT_NEEDED';
  end if;
  target_script := private.practice_script(p_assignment_id, auth.uid());
  select array_agg(m.word[1] order by m.n) into expected
  from regexp_matches(target_script, '\[([^][\n]+)\]', 'g') with ordinality m(word, n);

  if jsonb_typeof(p_answers) is distinct from 'array' then
    raise exception 'INVALID_ANSWERS';
  elsif jsonb_array_length(p_answers) <> cardinality(expected) or exists (
    select 1 from jsonb_array_elements(p_answers) a
    where jsonb_typeof(a) <> 'string' or char_length(a #>> '{}') > 200
  ) then
    raise exception 'INVALID_ANSWERS';
  elsif exists (
    select 1 from jsonb_array_elements_text(p_answers) a
    where private.normalize_answer(a) = ''
  ) then
    raise exception 'INCOMPLETE';
  end if;

  insert into public.script_practices (assignment_id, student_id, script, answers, results)
  select p_assignment_id, auth.uid(), target_script, p_answers, jsonb_agg(
    private.normalize_answer(a) = private.normalize_answer(expected[n]) order by n
  )
  from jsonb_array_elements_text(p_answers) with ordinality t(a, n)
  on conflict do nothing;
end;
$$;

alter table public.assignment_guides enable row level security;
alter table public.script_practices enable row level security;
revoke all on public.assignment_guides, public.script_practices from anon, authenticated;
grant select on public.assignment_guides, public.script_practices to authenticated;
revoke execute on function
  public.save_guide(uuid, text, jsonb, boolean),
  public.script_locked(uuid),
  public.can_view_guide(uuid),
  public.get_script_practice(uuid),
  public.submit_script_practice(uuid, jsonb),
  public.homework_state(public.submissions),
  public.skill_scores(public.submissions),
  public.finish_script_practice(uuid)
from public, anon;
grant execute on function
  public.save_guide(uuid, text, jsonb, boolean),
  public.script_locked(uuid),
  public.can_view_guide(uuid),
  public.get_script_practice(uuid),
  public.submit_script_practice(uuid, jsonb),
  public.homework_state(public.submissions),
  public.skill_scores(public.submissions),
  public.finish_script_practice(uuid)
to authenticated;

drop policy if exists "Staff, and students after submitting, can view guides" on public.assignment_guides;
create policy "Staff, and students after submitting, can view guides"
  on public.assignment_guides for select to authenticated
  using (public.is_assignment_staff(assignment_id) or public.can_view_guide(assignment_id));

drop policy if exists "Staff and self can view script practices" on public.script_practices;
create policy "Staff and self can view script practices"
  on public.script_practices for select to authenticated
  using (student_id = auth.uid() or public.is_assignment_staff(assignment_id));

-- Học sinh xem được đáp án khi được xem lời giải, hoặc khi đã nộp bài và đã hết hạn.
-- Còn phải điền lại script thì chưa.
drop policy if exists "Staff, and students after the deadline, can view keys" on public.assignment_keys;
create policy "Staff, and students after the deadline, can view keys"
  on public.assignment_keys for select to authenticated
  using (
    public.is_assignment_staff(assignment_id)
    or public.can_view_guide(assignment_id)
    or (
      exists (
        select 1 from public.submissions s
        join public.assignments a on a.id = s.assignment_id
        where s.assignment_id = assignment_keys.assignment_id
          and s.student_id = auth.uid() and a.due_at < now()
      )
      and not public.script_locked(assignment_id)
    )
  );

drop policy if exists "Teachers and members can view assignments" on public.assignments;
create policy "Teachers and members can view assignments"
  on public.assignments for select to authenticated
  using (public.is_class_staff(class_id) or public.is_class_member(class_id));

drop policy if exists "Teachers and self can view submissions" on public.submissions;
create policy "Teachers and self can view submissions"
  on public.submissions for select to authenticated
  using (student_id = auth.uid() or public.is_assignment_staff(assignment_id));

-- ===== Điểm danh (giáo viên và trợ giảng) =====
create table if not exists public.class_sessions (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  held_on date not null,
  unique (class_id, held_on)
);

-- Có dòng = buổi được đếm vào 10 buổi, dù có mặt hay vắng. Không có dòng = không tính buổi đó.
-- excused: vắng có phép, vẫn đếm buổi nhưng không tính tiền.
create table if not exists public.attendance (
  session_id uuid not null references public.class_sessions(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  present boolean not null,
  primary key (session_id, student_id)
);

alter table public.attendance add column if not exists excused boolean not null default false
  check (not (present and excused));

create index if not exists attendance_student_id_idx on public.attendance (student_id);

create or replace function public.is_session_staff(target_session uuid)
returns boolean
language sql stable
security definer set search_path = ''
as $$
  select exists (
    select 1 from public.class_sessions
    where id = target_session and public.is_class_staff(class_id)
  );
$$;

drop function if exists public.save_attendance(uuid, date, uuid[], uuid[]);
create or replace function public.save_attendance(
  p_class_id uuid, p_held_on date, p_present uuid[], p_absent uuid[], p_excused uuid[] default '{}'
)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  target_session uuid;
  chosen_ids constant uuid[] := p_present || p_absent || p_excused;
begin
  if not public.is_class_staff(p_class_id) then
    raise exception 'NOT_CLASS_STAFF';
  end if;
  if p_held_on > (now() at time zone 'Asia/Ho_Chi_Minh')::date then
    raise exception 'FUTURE_DATE';
  end if;
  if cardinality(chosen_ids) = 0 then
    raise exception 'NO_STUDENTS';
  end if;
  if p_present && p_absent or p_present && p_excused or p_absent && p_excused or exists (
    select 1 from unnest(chosen_ids) as chosen(id)
    where not exists (
      select 1 from public.class_members
      where class_id = p_class_id and student_id = chosen.id
    )
  ) then
    raise exception 'INVALID_STUDENTS';
  end if;

  insert into public.class_sessions (class_id, held_on)
  values (p_class_id, p_held_on)
  on conflict (class_id, held_on) do update set held_on = excluded.held_on
  returning id into target_session;

  delete from public.attendance
  where session_id = target_session and student_id <> all (chosen_ids);

  insert into public.attendance (session_id, student_id, present, excused)
  select target_session, id, id = any (p_present), id = any (p_excused)
  from (select distinct unnest(chosen_ids) as id) chosen
  on conflict (session_id, student_id) do update
    set present = excluded.present, excused = excluded.excused;
end;
$$;

create or replace function public.delete_session(p_session_id uuid)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_session_staff(p_session_id) then
    raise exception 'NOT_CLASS_STAFF';
  end if;
  delete from public.class_sessions where id = p_session_id;
end;
$$;

-- ===== Học phí (chỉ giáo viên, trợ giảng và học sinh không đọc được) =====
-- Giá áp dụng từ from_month trở đi, nên đổi giá không làm đổi học phí các tháng trước
create table if not exists public.class_fees (
  class_id uuid not null references public.classes(id) on delete cascade,
  from_month date not null check (extract(day from from_month) = 1),
  price_per_session integer not null check (price_per_session between 0 and 10000000),
  primary key (class_id, from_month)
);

create table if not exists public.tuition_payments (
  class_id uuid not null references public.classes(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  amount integer not null check (amount > 0),
  paid_at timestamptz not null default now(),
  primary key (class_id, student_id, month)
);

create or replace function public.set_class_fee(p_class_id uuid, p_month date, p_price integer)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_class_teacher(p_class_id) then
    raise exception 'NOT_CLASS_TEACHER';
  end if;
  insert into public.class_fees (class_id, from_month, price_per_session)
  values (p_class_id, p_month, p_price)
  on conflict (class_id, from_month) do update
    set price_per_session = excluded.price_per_session;
end;
$$;

-- Ghi tổng số tiền học sinh đã đóng cho tháng đó
create or replace function public.record_payment(
  p_class_id uuid, p_student_id uuid, p_month date, p_amount integer
)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_class_teacher(p_class_id) then
    raise exception 'NOT_CLASS_TEACHER';
  end if;
  if not exists (
    select 1 from public.class_members
    where class_id = p_class_id and student_id = p_student_id
  ) then
    raise exception 'INVALID_STUDENTS';
  end if;
  insert into public.tuition_payments (class_id, student_id, month, amount)
  values (p_class_id, p_student_id, p_month, p_amount)
  on conflict (class_id, student_id, month) do update
    set amount = excluded.amount, paid_at = now();
end;
$$;

create or replace function public.remove_payment(p_class_id uuid, p_student_id uuid, p_month date)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_class_teacher(p_class_id) then
    raise exception 'NOT_CLASS_TEACHER';
  end if;
  delete from public.tuition_payments
  where class_id = p_class_id and student_id = p_student_id and month = p_month;
end;
$$;

-- ===== Phân quyền điểm danh và học phí =====
alter table public.class_sessions enable row level security;
alter table public.attendance enable row level security;
alter table public.class_fees enable row level security;
alter table public.tuition_payments enable row level security;

revoke all on public.class_sessions, public.attendance,
  public.class_fees, public.tuition_payments from anon, authenticated;
grant select on public.class_sessions, public.attendance,
  public.class_fees, public.tuition_payments to authenticated;

revoke execute on function
  public.is_session_staff(uuid),
  public.save_attendance(uuid, date, uuid[], uuid[], uuid[]),
  public.delete_session(uuid),
  public.set_class_fee(uuid, date, integer),
  public.record_payment(uuid, uuid, date, integer),
  public.remove_payment(uuid, uuid, date)
from public, anon;
grant execute on function
  public.is_session_staff(uuid),
  public.save_attendance(uuid, date, uuid[], uuid[], uuid[]),
  public.delete_session(uuid),
  public.set_class_fee(uuid, date, integer),
  public.record_payment(uuid, uuid, date, integer),
  public.remove_payment(uuid, uuid, date)
to authenticated;

drop policy if exists "Staff can view sessions" on public.class_sessions;
create policy "Staff can view sessions"
  on public.class_sessions for select to authenticated
  using (public.is_class_staff(class_id));

drop policy if exists "Staff can view attendance" on public.attendance;
create policy "Staff can view attendance"
  on public.attendance for select to authenticated
  using (public.is_session_staff(session_id));

drop policy if exists "Teachers can view fees" on public.class_fees;
create policy "Teachers can view fees"
  on public.class_fees for select to authenticated
  using (public.is_class_teacher(class_id));

drop policy if exists "Teachers can view payments" on public.tuition_payments;
create policy "Teachers can view payments"
  on public.tuition_payments for select to authenticated
  using (public.is_class_teacher(class_id));

-- ===== Kết quả: mini test và nhận xét sau mỗi 10 buổi =====
create table if not exists public.mini_tests (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  held_on date not null
);

-- Kỹ năng không kiểm tra thì để trống
create table if not exists public.mini_test_scores (
  test_id uuid not null references public.mini_tests(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  listening numeric(3, 1) check (listening between 0 and 10),
  speaking numeric(3, 1) check (speaking between 0 and 10),
  reading numeric(3, 1) check (reading between 0 and 10),
  writing numeric(3, 1) check (writing between 0 and 10),
  vocabulary numeric(3, 1) check (vocabulary between 0 and 10),
  primary key (test_id, student_id),
  check (num_nonnulls(listening, speaking, reading, writing, vocabulary) > 0)
);

-- Web tự viết nhận xét; chỉ lưu ở đây khi giáo viên hoặc trợ giảng sửa lại.
-- period 1 = buổi 1-10, period 2 = buổi 11-20...
create table if not exists public.report_comments (
  class_id uuid not null references public.classes(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  period integer not null check (period > 0),
  comment text not null check (char_length(comment) between 1 and 5000),
  primary key (class_id, student_id, period)
);

create index if not exists mini_tests_class_id_idx on public.mini_tests (class_id);
create index if not exists mini_test_scores_student_id_idx on public.mini_test_scores (student_id);

create or replace function public.is_test_staff(target_test uuid)
returns boolean
language sql stable
security definer set search_path = ''
as $$
  select exists (
    select 1 from public.mini_tests
    where id = target_test and public.is_class_staff(class_id)
  );
$$;

-- p_test_id = null là tạo bài mới. p_scores: [{"student_id": "...", "listening": 7.5, ...}]
create or replace function public.save_mini_test(
  p_test_id uuid, p_class_id uuid, p_title text, p_held_on date, p_scores jsonb
)
returns uuid
language plpgsql
security definer set search_path = ''
as $$
declare
  target_test uuid := p_test_id;
begin
  if not public.is_class_staff(p_class_id) then
    raise exception 'NOT_CLASS_STAFF';
  end if;
  if p_held_on > (now() at time zone 'Asia/Ho_Chi_Minh')::date then
    raise exception 'FUTURE_DATE';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(p_scores) as s(student_id uuid)
    where not exists (
      select 1 from public.class_members m
      where m.class_id = p_class_id and m.student_id = s.student_id
    )
  ) then
    raise exception 'INVALID_STUDENTS';
  end if;

  if target_test is null then
    insert into public.mini_tests (class_id, title, held_on)
    values (p_class_id, trim(p_title), p_held_on)
    returning id into target_test;
  else
    update public.mini_tests set title = trim(p_title), held_on = p_held_on
    where id = target_test and class_id = p_class_id;
    if not found then
      raise exception 'NOT_CLASS_STAFF';
    end if;
    delete from public.mini_test_scores where test_id = target_test;
  end if;

  insert into public.mini_test_scores
    (test_id, student_id, listening, speaking, reading, writing, vocabulary)
  select target_test, s.student_id, s.listening, s.speaking, s.reading, s.writing, s.vocabulary
  from jsonb_to_recordset(p_scores) as s(
    student_id uuid, listening numeric, speaking numeric, reading numeric, writing numeric,
    vocabulary numeric
  );
  return target_test;
end;
$$;

-- Bảng xếp hạng của lớp không theo Unit: điểm trung bình mini test, bằng điểm thì em có
-- tỉ lệ nộp BTVN cao hơn xếp trên, chưa có điểm (points trống) thì xếp cuối. Cách đếm bài thiếu giống trang Kết quả (src/lib/progress.ts).
-- Chỉ trả về họ tên, không có email. BTVN tính theo tháng của hạn nộp.
-- p_months_ago: 0 là tháng này, 1 là tháng trước, để trống là từ trước đến nay.
create or replace function public.class_leaderboard(
  p_class_id uuid, p_months_ago integer default null)
returns table (
  place integer,
  full_name text,
  points numeric,
  submitted integer,
  total integer,
  is_me boolean
)
language plpgsql stable
security definer set search_path = ''
as $$
begin
  if not public.is_class_staff(p_class_id) and not public.is_class_member(p_class_id) then
    raise exception 'NOT_CLASS_MEMBER';
  end if;
  return query
  with period as (
    select case when p_months_ago is null then '-infinity'::date
        else (month - make_interval(months => p_months_ago))::date end as first_day,
      case when p_months_ago is null then 'infinity'::date
        else (month - make_interval(months => p_months_ago - 1))::date end as next_first_day
    from (select date_trunc('month', now() at time zone 'Asia/Ho_Chi_Minh') as month) m
  ), students as (
    -- Bài hết hạn trước buổi học đầu tiên của em thì không tính là thiếu
    select m.student_id, coalesce(
      (select min(s.held_on) from public.class_sessions s
        join public.attendance a on a.session_id = s.id and a.student_id = m.student_id
        where s.class_id = p_class_id),
      (m.joined_at at time zone 'Asia/Ho_Chi_Minh')::date) as start_day
    from public.class_members m where m.class_id = p_class_id
  ), homework as (
    -- Bài nghe còn phải điền lại script: còn hạn thì chưa đếm, quá hạn thì tính là thiếu
    select st.student_id,
      count(*) filter (where progress.state in ('done', 'late'))::integer as submitted,
      count(*)::integer as total
    from students st
    cross join period
    join public.assignments a on a.class_id = p_class_id
      and (a.due_at at time zone 'Asia/Ho_Chi_Minh')::date >= period.first_day
      and (a.due_at at time zone 'Asia/Ho_Chi_Minh')::date < period.next_first_day
    left join public.submissions s
      on s.assignment_id = a.id and s.student_id = st.student_id
    cross join lateral (
      select case when s.id is not null then private.homework_state(a.id, st.student_id) end as state
    ) progress
    where progress.state <> 'script'
      or (s.id is null and a.due_at < now() and (a.due_at at time zone 'Asia/Ho_Chi_Minh')::date >= st.start_day)
    group by st.student_id
  ), tests as (
    -- Trung bình từng bài trước (bỏ kỹ năng không kiểm tra), rồi trung bình các bài
    select x.student_id, round(avg((
        select avg(v) from unnest(
          array[x.listening, x.speaking, x.reading, x.writing, x.vocabulary]) v
      )), 1) as points
    from public.mini_test_scores x
    join public.mini_tests t on t.id = x.test_id and t.class_id = p_class_id
    cross join period
    where t.held_on >= period.first_day and t.held_on < period.next_first_day
    group by x.student_id
  ), totals as (
    select st.student_id, t.points,
      coalesce(h.submitted, 0) as submitted, coalesce(h.total, 0) as total
    from students st
    left join homework h on h.student_id = st.student_id
    left join tests t on t.student_id = st.student_id
    where h.student_id is not null or t.student_id is not null
  )
  select (rank() over (order by t.points desc nulls last,
      coalesce(t.submitted::numeric / nullif(t.total, 0), 0) desc))::integer,
    p.full_name, t.points, t.submitted, t.total, t.student_id is not distinct from auth.uid()
  from totals t
  join public.profiles p on p.id = t.student_id
  order by 1, 2;
end;
$$;

create or replace function public.delete_mini_test(p_test_id uuid)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_test_staff(p_test_id) then
    raise exception 'NOT_CLASS_STAFF';
  end if;
  delete from public.mini_tests where id = p_test_id;
end;
$$;

-- Để trống nhận xét là quay về nhận xét tự động
create or replace function public.save_report_comment(
  p_class_id uuid, p_student_id uuid, p_period integer, p_comment text
)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_class_staff(p_class_id) then
    raise exception 'NOT_CLASS_STAFF';
  end if;
  if not exists (
    select 1 from public.class_members
    where class_id = p_class_id and student_id = p_student_id
  ) then
    raise exception 'INVALID_STUDENTS';
  end if;

  if trim(p_comment) = '' then
    delete from public.report_comments
    where class_id = p_class_id and student_id = p_student_id and period = p_period;
  else
    insert into public.report_comments (class_id, student_id, period, comment)
    values (p_class_id, p_student_id, p_period, trim(p_comment))
    on conflict (class_id, student_id, period) do update set comment = excluded.comment;
  end if;
end;
$$;

-- ===== Phân quyền kết quả =====
alter table public.mini_tests enable row level security;
alter table public.mini_test_scores enable row level security;
alter table public.report_comments enable row level security;

revoke all on public.mini_tests, public.mini_test_scores, public.report_comments
  from anon, authenticated;
grant select on public.mini_tests, public.mini_test_scores, public.report_comments
  to authenticated;

revoke execute on function
  public.is_test_staff(uuid),
  public.save_mini_test(uuid, uuid, text, date, jsonb),
  public.delete_mini_test(uuid),
  public.class_leaderboard(uuid, integer),
  public.save_report_comment(uuid, uuid, integer, text)
from public, anon;
grant execute on function
  public.is_test_staff(uuid),
  public.save_mini_test(uuid, uuid, text, date, jsonb),
  public.delete_mini_test(uuid),
  public.class_leaderboard(uuid, integer),
  public.save_report_comment(uuid, uuid, integer, text)
to authenticated;

drop policy if exists "Staff and members can view tests" on public.mini_tests;
create policy "Staff and members can view tests"
  on public.mini_tests for select to authenticated
  using (public.is_class_staff(class_id) or public.is_class_member(class_id));

drop policy if exists "Staff and self can view test scores" on public.mini_test_scores;
create policy "Staff and self can view test scores"
  on public.mini_test_scores for select to authenticated
  using (student_id = auth.uid() or public.is_test_staff(test_id));

drop policy if exists "Staff and self can view comments" on public.report_comments;
create policy "Staff and self can view comments"
  on public.report_comments for select to authenticated
  using (student_id = auth.uid() or public.is_class_staff(class_id));

-- Học sinh xem được các buổi của lớp mình và điểm danh của riêng mình (không xem được học phí)
drop policy if exists "Members can view sessions" on public.class_sessions;
create policy "Members can view sessions"
  on public.class_sessions for select to authenticated
  using (public.is_class_member(class_id));

drop policy if exists "Students can view own attendance" on public.attendance;
create policy "Students can view own attendance"
  on public.attendance for select to authenticated
  using (student_id = auth.uid());

-- ===== Bài học và luyện nói =====
-- Có video_id (YouTube) hoặc video_path (video tải lên kho "videos") là bài shadowing,
-- sentences là các câu trong video (thời gian tính bằng giây):
--   [{"text": "...", "start": 1.2, "end": 3.4}]
-- Không có video là bài trả lời câu hỏi, sentences là các câu hỏi; tranh nằm trong kho "homework":
--   [{"part": "ielts1", "text": "..."}, {"part": "picture", "text": "...", "image": "<lớp>/assignment/<tên>"}]
create table if not exists public.lessons (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  video_id text check (video_id ~ '^[A-Za-z0-9_-]{11}$'),
  video_path text,
  sentences jsonb not null,
  due_at timestamptz not null,
  created_at timestamptz not null default now(),
  check (video_id is null or video_path is null)
);

-- Mỗi câu giữ một video học sinh nói, lưu lại thì thay bản cũ. sentence là vị trí câu, bắt đầu từ 0.
-- heard, accuracy: chữ máy nghe được và phần trăm đúng, để trống khi chưa phân tích.
create table if not exists public.recordings (
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  sentence integer not null check (sentence >= 0),
  path text not null,
  heard text check (char_length(heard) <= 2000),
  accuracy integer check (accuracy between 0 and 100),
  saved_at timestamptz not null default now(),
  primary key (lesson_id, student_id, sentence)
);

create index if not exists lessons_class_id_idx on public.lessons (class_id);
create index if not exists recordings_student_id_idx on public.recordings (student_id);
create index if not exists recordings_path_idx on public.recordings (path);

create or replace function public.is_lesson_staff(target_lesson uuid)
returns boolean
language sql stable
security definer set search_path = ''
as $$
  select exists (
    select 1 from public.lessons
    where id = target_lesson and public.is_class_staff(class_id)
  );
$$;

-- p_lesson_id = null là tạo bài mới. Đã có người ghi âm thì không đổi được số câu.
create or replace function public.save_lesson(
  p_lesson_id uuid, p_class_id uuid, p_title text,
  p_video_id text, p_video_path text, p_sentences jsonb, p_due_at timestamptz
)
returns uuid
language plpgsql
security definer set search_path = ''
as $$
declare
  target_lesson uuid := p_lesson_id;
  old_lesson public.lessons;
  is_questions boolean := p_video_id is null and p_video_path is null;
begin
  if not public.is_class_staff(p_class_id) then
    raise exception 'NOT_CLASS_STAFF';
  end if;
  if jsonb_typeof(p_sentences) is distinct from 'array' then
    raise exception 'INVALID_SENTENCES';
  end if;
  if jsonb_array_length(p_sentences) not between 1 and 300 or exists (
    select 1 from jsonb_array_elements(p_sentences) s
    where char_length(trim(coalesce(s->>'text', ''))) not between 1 and 1000
  ) then
    raise exception 'INVALID_SENTENCES';
  end if;
  if p_video_path is not null and not starts_with(p_video_path, p_class_id || '/') then
    raise exception 'INVALID_PATH';
  end if;
  if is_questions then
    -- Bài trả lời câu hỏi: dạng mô tả tranh phải có tranh của chính lớp này
    if exists (
      select 1 from jsonb_array_elements(p_sentences) s
      where case
        when s->>'part' in ('ielts1', 'ielts2', 'ielts3') then s ? 'image'
        when s->>'part' = 'picture' then
          not starts_with(coalesce(s->>'image', ''), p_class_id || '/assignment/')
        else true
      end
    ) then
      raise exception 'INVALID_SENTENCES';
    end if;
  else
    if exists (
      select 1 from jsonb_array_elements(p_sentences) s
      where jsonb_typeof(s->'start') is distinct from 'number'
        or jsonb_typeof(s->'end') is distinct from 'number'
    ) then
      raise exception 'INVALID_SENTENCES';
    end if;
    if exists (
      select 1 from jsonb_array_elements(p_sentences) s
      where (s->>'start')::numeric < 0 or (s->>'end')::numeric <= (s->>'start')::numeric
    ) then
      raise exception 'INVALID_SENTENCES';
    end if;
  end if;

  if target_lesson is null then
    insert into public.lessons (class_id, title, video_id, video_path, sentences, due_at)
    values (p_class_id, trim(p_title), p_video_id, p_video_path, p_sentences, p_due_at)
    returning id into target_lesson;
    return target_lesson;
  end if;

  select * into old_lesson
  from public.lessons where id = target_lesson and class_id = p_class_id for update;
  if old_lesson.id is null then
    raise exception 'NOT_CLASS_STAFF';
  end if;
  if (old_lesson.video_id is null and old_lesson.video_path is null) <> is_questions then
    raise exception 'INVALID_SENTENCES';
  end if;
  if jsonb_array_length(old_lesson.sentences) <> jsonb_array_length(p_sentences) and exists (
    select 1 from public.recordings where lesson_id = target_lesson
  ) then
    raise exception 'HAS_RECORDINGS';
  end if;
  update public.lessons
  set title = trim(p_title), video_id = p_video_id, video_path = p_video_path,
      sentences = p_sentences, due_at = p_due_at
  where id = target_lesson;
  return target_lesson;
end;
$$;

-- Tranh trong bài luyện nói cũng là file đang dùng, không cho dọn
create or replace function public.is_homework_file_used(path text)
returns boolean
language sql stable
security definer set search_path = ''
as $$
  select exists (
    select 1 from public.assignments
    where files @> jsonb_build_array(jsonb_build_object('path', path))
  ) or exists (
    select 1 from public.submissions
    where files @> jsonb_build_array(jsonb_build_object('path', path))
  ) or exists (
    select 1 from public.lessons
    where sentences @> jsonb_build_array(jsonb_build_object('image', path))
  ) or exists (
    select 1 from public.class_documents
    where files @> jsonb_build_array(jsonb_build_object('path', path))
  );
$$;

-- Bài đã có người nói chỉ xóa được khi giáo viên xác nhận xóa luôn video của học sinh
drop function if exists public.delete_lesson(uuid);
create or replace function public.delete_lesson(
  p_lesson_id uuid, p_with_recordings boolean default false
)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_lesson_staff(p_lesson_id) then
    raise exception 'NOT_CLASS_STAFF';
  end if;
  perform 1 from public.lessons where id = p_lesson_id for update;
  if not p_with_recordings and exists (
    select 1 from public.recordings where lesson_id = p_lesson_id
  ) then
    raise exception 'HAS_RECORDINGS';
  end if;
  delete from public.lessons where id = p_lesson_id;
end;
$$;

-- Trả về đường dẫn bản ghi cũ (nếu bị thay) để trình duyệt dọn file
create or replace function public.save_recording(
  p_lesson_id uuid, p_sentence integer, p_path text,
  p_heard text default null, p_accuracy integer default null
)
returns text
language plpgsql
security definer set search_path = ''
as $$
declare
  target public.lessons;
  old_path text;
begin
  select * into target from public.lessons where id = p_lesson_id for share;
  if target.id is null or not public.is_class_member(target.class_id) then
    raise exception 'NOT_CLASS_MEMBER';
  end if;
  if p_sentence is null or p_sentence not between 0 and jsonb_array_length(target.sentences) - 1 then
    raise exception 'INVALID_SENTENCE';
  end if;
  if not starts_with(
    coalesce(p_path, ''), target.class_id || '/' || target.id || '/' || auth.uid() || '/'
  ) then
    raise exception 'INVALID_PATH';
  end if;

  select path into old_path from public.recordings
  where lesson_id = p_lesson_id and student_id = auth.uid() and sentence = p_sentence;

  insert into public.recordings (lesson_id, student_id, sentence, path, heard, accuracy)
  values (p_lesson_id, auth.uid(), p_sentence, p_path, p_heard, p_accuracy)
  on conflict (lesson_id, student_id, sentence) do update
    set path = excluded.path, heard = excluded.heard, accuracy = excluded.accuracy,
        saved_at = now();
  return nullif(old_path, p_path);
end;
$$;

-- Kho video học sinh nói (riêng tư): <lớp>/<bài học>/<học sinh>/<tên>
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('recordings', 'recordings', false, 52428800, array['video/webm', 'video/mp4'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.can_write_recording(path text)
returns boolean
language sql stable
security definer set search_path = ''
as $$
  select split_part(path, '/', 3) = auth.uid()::text and exists (
    select 1 from public.lessons l
    where l.id::text = split_part(path, '/', 2)
      and l.class_id::text = split_part(path, '/', 1)
      and public.is_class_member(l.class_id)
  );
$$;

create or replace function public.can_read_recording(path text)
returns boolean
language sql stable
security definer set search_path = ''
as $$
  select public.can_write_recording(path) or exists (
    select 1 from public.classes c
    where c.id::text = split_part(path, '/', 1) and public.is_class_staff(c.id)
  );
$$;

create or replace function public.is_recording_used(target_path text)
returns boolean
language sql stable
security definer set search_path = ''
as $$
  select exists (select 1 from public.recordings where path = target_path);
$$;

drop policy if exists "Recordings: read" on storage.objects;
create policy "Recordings: read"
  on storage.objects for select to authenticated
  using (bucket_id = 'recordings' and public.can_read_recording(name));

drop policy if exists "Recordings: upload" on storage.objects;
create policy "Recordings: upload"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'recordings' and public.can_write_recording(name));

drop policy if exists "Recordings: remove unused" on storage.objects;
create policy "Recordings: remove unused"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'recordings'
    and public.can_write_recording(name)
    and not public.is_recording_used(name)
  );

alter table public.lessons enable row level security;
alter table public.recordings enable row level security;

revoke all on public.lessons, public.recordings from anon, authenticated;
grant select on public.lessons, public.recordings to authenticated;

revoke execute on function
  public.is_lesson_staff(uuid),
  public.save_lesson(uuid, uuid, text, text, text, jsonb, timestamptz),
  public.delete_lesson(uuid, boolean),
  public.save_recording(uuid, integer, text, text, integer),
  public.can_write_recording(text),
  public.can_read_recording(text),
  public.is_recording_used(text)
from public, anon;
grant execute on function
  public.is_lesson_staff(uuid),
  public.save_lesson(uuid, uuid, text, text, text, jsonb, timestamptz),
  public.delete_lesson(uuid, boolean),
  public.save_recording(uuid, integer, text, text, integer),
  public.can_write_recording(text),
  public.can_read_recording(text),
  public.is_recording_used(text)
to authenticated;

drop policy if exists "Staff and members can view lessons" on public.lessons;
create policy "Staff and members can view lessons"
  on public.lessons for select to authenticated
  using (public.is_class_staff(class_id) or public.is_class_member(class_id));

drop policy if exists "Staff and self can view recordings" on public.recordings;
create policy "Staff and self can view recordings"
  on public.recordings for select to authenticated
  using (student_id = auth.uid() or public.is_lesson_staff(lesson_id));

-- ===== Nháp ý tưởng nói của học sinh =====
-- Học sinh đọc nháp của mình, giáo viên và trợ giảng đọc nháp của lớp
create table if not exists public.speaking_notes (
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  question smallint not null,
  notes text not null check (char_length(notes) between 1 and 3000),
  updated_at timestamptz not null default now(),
  primary key (lesson_id, student_id, question)
);
create index if not exists speaking_notes_student_id_idx on public.speaking_notes (student_id);
alter table public.speaking_notes enable row level security;
revoke all on public.speaking_notes from anon, authenticated;
grant select on public.speaking_notes to authenticated;

drop policy if exists "Speaking notes: read" on public.speaking_notes;
create policy "Speaking notes: read"
  on public.speaking_notes for select to authenticated
  using (student_id = auth.uid() or public.is_lesson_staff(lesson_id));

-- Xóa trống là bỏ nháp
create or replace function public.save_speaking_notes(
  p_lesson_id uuid, p_question integer, p_notes text
)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  target public.lessons;
begin
  select * into target from public.lessons where id = p_lesson_id for share;
  if target.id is null or not public.is_class_member(target.class_id) then
    raise exception 'NOT_CLASS_MEMBER';
  end if;
  if p_question is null or p_question not between 0 and jsonb_array_length(target.sentences) - 1 then
    raise exception 'INVALID_SENTENCE';
  end if;
  if trim(coalesce(p_notes, '')) = '' then
    delete from public.speaking_notes
    where lesson_id = p_lesson_id and student_id = auth.uid() and question = p_question;
    return;
  end if;
  insert into public.speaking_notes (lesson_id, student_id, question, notes)
  values (p_lesson_id, auth.uid(), p_question, p_notes)
  on conflict (lesson_id, student_id, question) do update
    set notes = excluded.notes, updated_at = now();
end;
$$;
revoke execute on function public.save_speaking_notes(uuid, integer, text) from public, anon;
grant execute on function public.save_speaking_notes(uuid, integer, text) to authenticated;

-- ===== Gợi ý ý tưởng nói từ AI =====
-- Chỉ máy chủ của web đọc và ghi bằng khóa bí mật. source là câu hỏi lúc hỏi AI
create table if not exists public.speaking_ideas (
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  question smallint not null,
  source text not null,
  ideas jsonb not null,
  created_at timestamptz not null default now(),
  primary key (lesson_id, question)
);
alter table public.speaking_ideas enable row level security;
revoke all on public.speaking_ideas from anon, authenticated;
grant select, insert, update on public.speaking_ideas to service_role;

-- Mỗi học sinh hỏi AI tối đa 20 lượt một ngày, để không tốn tiền ngoài ý muốn
create table if not exists public.speaking_ai_uses (
  student_id uuid not null references public.profiles(id) on delete cascade,
  day date not null,
  uses smallint not null default 1,
  primary key (student_id, day)
);
alter table public.speaking_ai_uses enable row level security;
revoke all on public.speaking_ai_uses from anon, authenticated;

create or replace function public.use_speaking_ai(p_student_id uuid)
returns boolean
language plpgsql
security definer set search_path = ''
as $$
begin
  insert into public.speaking_ai_uses as u (student_id, day)
  values (p_student_id, (now() at time zone 'Asia/Ho_Chi_Minh')::date)
  on conflict (student_id, day) do update set uses = u.uses + 1
    where u.uses < 20;
  return found;
end;
$$;
revoke execute on function public.use_speaking_ai(uuid) from public, anon, authenticated;
grant execute on function public.use_speaking_ai(uuid) to service_role;

-- ===== Nhận xét bài luyện nói =====
-- Mỗi câu của học sinh có một nhận xét và một mức điểm riêng
create table if not exists public.speaking_comments (
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  sentence smallint not null,
  comment text not null check (char_length(comment) <= 5000),
  rating text check (rating in ('very_good', 'good', 'fair', 'needs_improvement')),
  updated_at timestamptz not null default now(),
  primary key (lesson_id, student_id, sentence)
);

-- Hạn quay lại video, chỉ có ở câu bị chấm needs_improvement
alter table public.speaking_comments add column if not exists redo_due_at timestamptz;

create index if not exists speaking_comments_student_id_idx
  on public.speaking_comments (student_id);

drop function if exists public.save_speaking_comment(uuid, uuid, text, text);
drop function if exists public.save_speaking_comments(uuid, uuid, jsonb);

-- p_answers: [{sentence, path, comment, rating}], path là bản quay giáo viên đang xem.
-- Để trống cả lời và điểm là xóa nhận xét, trừ khi nhận xét đó dành cho bản quay cũ.
-- p_redo_due_at: hạn chung cho các câu phải quay lại, đổi hạn thì học sinh được báo lại.
-- Trả về các câu có nhận xét mới, để báo cho học sinh.
create or replace function public.save_speaking_comments(
  p_lesson_id uuid, p_student_id uuid, p_answers jsonb,
  p_redo_due_at timestamptz default null
)
returns integer[]
language plpgsql
security definer set search_path = ''
as $$
declare
  item record;
  take public.recordings;
  old public.speaking_comments;
  outdated boolean;
  same boolean;
  blank boolean;
  redo_due timestamptz;
  changed integer[] := '{}';
  redo integer[] := '{}';
begin
  if not public.is_lesson_staff(p_lesson_id) then
    raise exception 'NOT_CLASS_STAFF';
  end if;

  for item in
    select a.sentence, a.path, trim(coalesce(a.comment, '')) as comment, a.rating
    from jsonb_to_recordset(p_answers)
      as a(sentence integer, path text, comment text, rating text)
    order by a.sentence
  loop
    select * into take from public.recordings
    where lesson_id = p_lesson_id and student_id = p_student_id and sentence = item.sentence
    for share;
    if take.lesson_id is null then
      raise exception 'NO_RECORDINGS';
    end if;
    select * into old from public.speaking_comments
    where lesson_id = p_lesson_id and student_id = p_student_id and sentence = item.sentence
    for update;

    blank := item.comment = '' and item.rating is null;
    redo_due := case when item.rating = 'needs_improvement' then p_redo_due_at end;
    same := case when old.lesson_id is null then blank
      else old.comment = item.comment and old.rating is not distinct from item.rating
        and old.redo_due_at is not distinct from redo_due end;
    outdated := old.lesson_id is not null and take.saved_at > old.updated_at;

    -- Học sinh quay lại trong lúc giáo viên đang viết
    if take.path is distinct from item.path then
      continue when same or blank;
      raise exception 'RECORDING_CHANGED';
    end if;
    if blank then
      if not outdated then
        delete from public.speaking_comments
        where lesson_id = p_lesson_id and student_id = p_student_id and sentence = item.sentence;
      end if;
      continue;
    end if;
    continue when same and not outdated;
    if redo_due <= now() then
      raise exception 'REDO_DUE_PAST';
    end if;

    insert into public.speaking_comments
      (lesson_id, student_id, sentence, comment, rating, redo_due_at)
    values (p_lesson_id, p_student_id, item.sentence, item.comment, item.rating, redo_due)
    on conflict (lesson_id, student_id, sentence) do update
      set comment = excluded.comment, rating = excluded.rating,
        redo_due_at = excluded.redo_due_at, updated_at = now();
    changed := changed || item.sentence;
    if item.rating = 'needs_improvement' then
      redo := redo || (item.sentence + 1);
    end if;
  end loop;

  if cardinality(changed) > 0 then
    insert into public.notifications (user_id, class_id, kind, message, path)
    select p_student_id, l.class_id,
      case when cardinality(redo) > 0 then 'redo' else 'feedback' end,
      case when cardinality(redo) > 0 then
        'Em cần quay lại câu ' || array_to_string(redo, ', ') || ' bài ' || l.title
          || coalesce(', hạn ' || to_char(
            p_redo_due_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM/YYYY'), '')
      else 'Giáo viên đã nhận xét bài Luyện nói: ' || l.title end,
      '/student/speaking/' || l.id
    from public.lessons l where l.id = p_lesson_id;
  end if;
  return changed;
end;
$$;

alter table public.speaking_comments enable row level security;
revoke all on public.speaking_comments from anon, authenticated;
grant select on public.speaking_comments to authenticated;

revoke execute on function public.save_speaking_comments(uuid, uuid, jsonb, timestamptz) from public, anon;
grant execute on function public.save_speaking_comments(uuid, uuid, jsonb, timestamptz) to authenticated;

drop policy if exists "Staff and self can view speaking comments" on public.speaking_comments;
create policy "Staff and self can view speaking comments"
  on public.speaking_comments for select to authenticated
  using (student_id = auth.uid() or public.is_lesson_staff(lesson_id));

-- ===== Kho video shadowing (riêng tư): <lớp>/<tên> =====
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('videos', 'videos', false, 52428800, array['video/mp4', 'video/webm'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.can_write_video(path text)
returns boolean
language sql stable
security definer set search_path = ''
as $$
  select exists (
    select 1 from public.classes c
    where c.id::text = split_part(path, '/', 1) and public.is_class_staff(c.id)
  );
$$;

create or replace function public.can_read_video(path text)
returns boolean
language sql stable
security definer set search_path = ''
as $$
  select exists (
    select 1 from public.classes c
    where c.id::text = split_part(path, '/', 1)
      and (public.is_class_staff(c.id) or public.is_class_member(c.id))
  );
$$;

create or replace function public.is_video_used(target_path text)
returns boolean
language sql stable
security definer set search_path = ''
as $$
  select exists (select 1 from public.lessons where video_path = target_path);
$$;

revoke execute on function
  public.can_write_video(text), public.can_read_video(text), public.is_video_used(text)
from public, anon;
grant execute on function
  public.can_write_video(text), public.can_read_video(text), public.is_video_used(text)
to authenticated;

drop policy if exists "Videos: read" on storage.objects;
create policy "Videos: read"
  on storage.objects for select to authenticated
  using (bucket_id = 'videos' and public.can_read_video(name));

drop policy if exists "Videos: upload" on storage.objects;
create policy "Videos: upload"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'videos' and public.can_write_video(name));

drop policy if exists "Videos: remove unused" on storage.objects;
create policy "Videos: remove unused"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'videos' and public.can_write_video(name) and not public.is_video_used(name)
  );

-- Xóa bài thì giáo viên dọn được cả file của học sinh không còn bài nào dùng.
-- can_write_video: là giáo viên hoặc trợ giảng của lớp ở đầu đường dẫn.
drop policy if exists "Homework files: staff remove unused" on storage.objects;
create policy "Homework files: staff remove unused"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'homework' and public.can_write_video(name) and not public.is_homework_file_used(name)
  );
drop policy if exists "Recordings: staff remove unused" on storage.objects;
create policy "Recordings: staff remove unused"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'recordings' and public.can_write_video(name) and not public.is_recording_used(name)
  );

-- ===== Học phí mỗi 10 buổi và liên hệ phụ huynh =====
-- billing: 'month' thu theo tháng, 'sessions' thu sau mỗi 10 buổi (gửi kèm báo cáo cho phụ huynh)
alter table public.classes add column if not exists billing text not null default 'month'
  check (billing in ('month', 'sessions'));

-- Danh sách từ file sheet của giáo viên. student_id chỉ có khi giáo viên tự ghép tay,
-- còn lại web ghép theo họ tên khi học sinh vào lớp.
create table if not exists public.parent_contacts (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  student_name text not null check (char_length(student_name) between 1 and 100),
  parent_name text not null default '' check (char_length(parent_name) <= 100),
  phone text not null check (phone ~ '^0[0-9]{9}$'),
  student_id uuid references public.profiles(id) on delete set null
);
create index if not exists parent_contacts_class_id_idx on public.parent_contacts (class_id);
create index if not exists parent_contacts_student_id_idx on public.parent_contacts (student_id);

-- Tin học phí của từng học sinh sau mỗi 10 buổi: đã gửi, đã đóng
create table if not exists public.tuition_notices (
  class_id uuid not null references public.classes(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  period integer not null check (period >= 1),
  amount integer not null check (amount >= 0),
  sent_at timestamptz,
  paid_at timestamptz,
  primary key (class_id, student_id, period)
);
create index if not exists tuition_notices_student_id_idx on public.tuition_notices (student_id);

create or replace function public.set_class_billing(p_class_id uuid, p_billing text)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_class_teacher(p_class_id) then
    raise exception 'NOT_CLASS_TEACHER';
  end if;
  update public.classes set billing = p_billing where id = p_class_id;
end;
$$;

-- Thay toàn bộ danh sách của lớp: [{"student_name", "parent_name", "phone", "student_id"}]
create or replace function public.save_parent_contacts(p_class_id uuid, p_contacts jsonb)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_class_teacher(p_class_id) then
    raise exception 'NOT_CLASS_TEACHER';
  end if;
  if jsonb_typeof(p_contacts) is distinct from 'array' then
    raise exception 'INVALID_CONTACTS';
  end if;
  if jsonb_array_length(p_contacts) > 500 then
    raise exception 'INVALID_CONTACTS';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_contacts) c
    where c->>'student_id' is not null and not exists (
      select 1 from public.class_members m
      where m.class_id = p_class_id and m.student_id::text = c->>'student_id'
    )
  ) then
    raise exception 'INVALID_STUDENTS';
  end if;

  delete from public.parent_contacts where class_id = p_class_id;
  insert into public.parent_contacts (class_id, student_name, parent_name, phone, student_id)
  select p_class_id, trim(c->>'student_name'), trim(coalesce(c->>'parent_name', '')),
    c->>'phone', (c->>'student_id')::uuid
  from jsonb_array_elements(p_contacts) c;
end;
$$;

create or replace function public.save_tuition_notice(
  p_class_id uuid, p_student_id uuid, p_period integer, p_amount integer,
  p_sent boolean, p_paid boolean
)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_class_teacher(p_class_id) then
    raise exception 'NOT_CLASS_TEACHER';
  end if;
  if not exists (
    select 1 from public.class_members
    where class_id = p_class_id and student_id = p_student_id
  ) then
    raise exception 'INVALID_STUDENTS';
  end if;

  if not p_sent and not p_paid then
    delete from public.tuition_notices
    where class_id = p_class_id and student_id = p_student_id and period = p_period;
    return;
  end if;
  insert into public.tuition_notices as n (class_id, student_id, period, amount, sent_at, paid_at)
  values (
    p_class_id, p_student_id, p_period, p_amount,
    case when p_sent then now() end, case when p_paid then now() end
  )
  on conflict (class_id, student_id, period) do update set
    amount = excluded.amount,
    sent_at = case when p_sent then coalesce(n.sent_at, now()) end,
    paid_at = case when p_paid then coalesce(n.paid_at, now()) end;
end;
$$;

alter table public.parent_contacts enable row level security;
alter table public.tuition_notices enable row level security;
revoke all on public.parent_contacts, public.tuition_notices from anon, authenticated;
grant select on public.parent_contacts, public.tuition_notices to authenticated;

revoke execute on function
  public.set_class_billing(uuid, text),
  public.save_parent_contacts(uuid, jsonb),
  public.save_tuition_notice(uuid, uuid, integer, integer, boolean, boolean)
from public, anon;
grant execute on function
  public.set_class_billing(uuid, text),
  public.save_parent_contacts(uuid, jsonb),
  public.save_tuition_notice(uuid, uuid, integer, integer, boolean, boolean)
to authenticated;

drop policy if exists "Teachers can view parent contacts" on public.parent_contacts;
create policy "Teachers can view parent contacts"
  on public.parent_contacts for select to authenticated
  using (public.is_class_teacher(class_id));

drop policy if exists "Teachers can view tuition notices" on public.tuition_notices;
create policy "Teachers can view tuition notices"
  on public.tuition_notices for select to authenticated
  using (public.is_class_teacher(class_id));

-- Mã QR nhận học phí (riêng tư): mỗi giáo viên một ảnh, đường dẫn <giáo viên>/qr
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payment-qr', 'payment-qr', false, 2097152, array['image/png'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Payment QR: own" on storage.objects;
create policy "Payment QR: own"
  on storage.objects for all to authenticated
  using (bucket_id = 'payment-qr' and name = auth.uid()::text || '/qr')
  with check (bucket_id = 'payment-qr' and name = auth.uid()::text || '/qr');

-- ===== Cảnh báo thiếu bài hoặc nộp muộn (Pre-class và Post-class) =====
-- Mỗi bài chỉ cảnh báo một học sinh một lần. number: đây là lần cảnh báo thứ mấy của em trong lớp.
create table if not exists public.homework_warnings (
  assignment_id uuid not null references public.assignments(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  number integer not null check (number > 0),
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  sent_at timestamptz,
  primary key (assignment_id, student_id)
);

create index if not exists homework_warnings_student_id_idx on public.homework_warnings (student_id);

-- Ghi các cảnh báo mới rồi trả về những cảnh báo cần gửi email.
-- Bỏ trống cả hai tham số là xét mọi lớp. Chỉ xét bài hết hạn trong 7 ngày gần đây,
-- để lần chạy đầu tiên không gửi dồn cảnh báo của các bài cũ.
drop function if exists public.collect_homework_warnings(uuid, uuid);
create function public.collect_homework_warnings(
  p_assignment_id uuid default null, p_student_id uuid default null
)
returns table (
  assignment_id uuid, student_id uuid, number integer, late boolean, unfinished boolean,
  title text, stage text, due_at timestamptz,
  class_id uuid, class_name text, email text, full_name text
)
language plpgsql
security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  -- Hai lần chạy trùng nhau thì lần sau phải chờ, để không đánh trùng số
  perform pg_advisory_xact_lock(hashtext('homework_warnings'));

  insert into public.homework_warnings (assignment_id, student_id, number)
  select a.id, m.student_id,
    coalesce((
      select max(w.number)
      from public.homework_warnings w
      join public.assignments other on other.id = w.assignment_id
      where w.student_id = m.student_id and other.class_id = a.class_id
    ), 0) + row_number() over (
      partition by a.class_id, m.student_id order by a.due_at, a.id
    )
  from public.assignments a
  join public.class_members m on m.class_id = a.class_id
  join public.classes c on c.id = a.class_id
  left join public.submissions s
    on s.assignment_id = a.id and s.student_id = m.student_id
  where a.stage in ('pre', 'post')
    and c.grade is null -- lớp THCS chỉ học theo Unit
    and c.deleted_at is null
    and a.due_at < now()
    and a.due_at > now() - interval '7 days'
    and m.joined_at < a.due_at
    and (
      s.id is null or private.homework_state(a.id, m.student_id) in ('late', 'overdue')
    )
    and (p_assignment_id is null or a.id = p_assignment_id)
    and (p_student_id is null or m.student_id = p_student_id)
    -- Bỏ bài đã cảnh báo trước khi đánh số, nếu không số lần sẽ bị nhảy
    and not exists (
      select 1 from public.homework_warnings w
      where w.assignment_id = a.id and w.student_id = m.student_id
    );

  -- Email gửi lỗi thì lần chạy sau (cách ít nhất 1 giờ) gửi lại, trong vòng 7 ngày
  return query
  with claimed as (
    update public.homework_warnings w
    set claimed_at = now()
    where w.sent_at is null
      and w.created_at > now() - interval '7 days'
      and (w.claimed_at is null or w.claimed_at < now() - interval '1 hour')
      and (p_assignment_id is null or w.assignment_id = p_assignment_id)
      and (p_student_id is null or w.student_id = p_student_id)
    returning w.assignment_id, w.student_id, w.number
  )
  select w.assignment_id, w.student_id, w.number, s.id is not null,
    coalesce(private.homework_state(a.id, w.student_id) in ('script', 'overdue'), false),
    a.title, a.stage, a.due_at, c.id, c.name, p.email, p.full_name
  from claimed w
  join public.assignments a on a.id = w.assignment_id
  join public.classes c on c.id = a.class_id and c.grade is null and c.deleted_at is null
  join public.class_members m on m.class_id = c.id and m.student_id = w.student_id
  join public.profiles p on p.id = w.student_id
  left join public.submissions s
    on s.assignment_id = a.id and s.student_id = w.student_id
  order by c.id, w.student_id, w.number;
end;
$$;

create or replace function public.mark_homework_warnings_sent(
  p_student_id uuid, p_assignment_ids uuid[]
)
returns void
language sql
security definer set search_path = ''
as $$
  update public.homework_warnings
  set sent_at = now()
  where student_id = p_student_id and assignment_id = any (p_assignment_ids);
$$;

-- Hai hàm trên chỉ máy chủ của web gọi được (bằng khóa bí mật), người dùng thì không
revoke execute on function
  public.collect_homework_warnings(uuid, uuid),
  public.mark_homework_warnings_sent(uuid, uuid[])
from public, anon, authenticated;
grant execute on function
  public.collect_homework_warnings(uuid, uuid),
  public.mark_homework_warnings_sent(uuid, uuid[])
to service_role;

alter table public.homework_warnings enable row level security;
revoke all on public.homework_warnings from anon, authenticated;
grant select on public.homework_warnings to authenticated;

drop policy if exists "Staff and self can view warnings" on public.homework_warnings;
create policy "Staff and self can view warnings"
  on public.homework_warnings for select to authenticated
  using (student_id = auth.uid() or public.is_assignment_staff(assignment_id));

-- ===== Lớp THCS: bài luyện theo Unit và chuyên đề =====
-- Bài thuộc về giáo viên và khối lớp, nên mọi lớp cùng khối của giáo viên dùng chung
create or replace function public.set_class_grade(p_class_id uuid, p_grade smallint)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_class_teacher(p_class_id) then
    raise exception 'NOT_CLASS_TEACHER';
  end if;
  update public.classes set grade = p_grade where id = p_class_id;
end;
$$;

create or replace function public.is_units_staff(p_teacher_id uuid, p_grade smallint)
returns boolean
language sql stable
security definer set search_path = ''
as $$
  select exists (
    select 1 from public.classes c
    where c.teacher_id = p_teacher_id and c.grade = p_grade and public.is_class_staff(c.id)
  );
$$;

create or replace function public.is_units_student(p_teacher_id uuid, p_grade smallint)
returns boolean
language sql stable
security definer set search_path = ''
as $$
  select exists (
    select 1 from public.classes c
    where c.teacher_id = p_teacher_id and c.grade = p_grade and public.is_class_member(c.id)
  );
$$;

create table if not exists public.unit_topics (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  grade smallint not null,
  name text not null check (char_length(name) between 1 and 100),
  created_at timestamptz not null default now()
);
create index if not exists unit_topics_owner_idx on public.unit_topics (teacher_id, grade);

-- questions: [{"label": "1", "text": "...", "options": ["...", "..."]}], không có đáp án.
-- choices: các nghĩa để nối từ, xếp theo bảng chữ cái. Bài nối V với N thì nửa đầu là
-- các danh từ, nửa sau là các nghĩa
create table if not exists public.unit_exercises (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  grade smallint not null,
  unit smallint check (unit between 1 and 12),
  topic_id uuid references public.unit_topics(id) on delete restrict,
  kind text not null check (kind in (
    'stress', 'sound', 'match', 'collocation', 'preposition', 'vocab_mcq', 'synonym', 'grammar_mcq', 'fix', 'written'
  )),
  title text not null check (char_length(title) between 1 and 200),
  intro text not null default '' check (char_length(intro) <= 2000),
  questions jsonb not null,
  choices jsonb not null default '[]',
  question_count integer generated always as (jsonb_array_length(questions)) stored,
  due_at timestamptz not null,
  created_at timestamptz not null default now(),
  check ((unit is null) <> (topic_id is null))
);
create index if not exists unit_exercises_owner_idx on public.unit_exercises (teacher_id, grade);
create index if not exists unit_exercises_topic_id_idx on public.unit_exercises (topic_id);

-- answers: [{"accepted": ["B"]}], cùng thứ tự với questions.
-- Bài sửa lỗi có thêm "wrong": vị trí các từ sai trong câu, đếm từ 0
create table if not exists public.unit_exercise_keys (
  exercise_id uuid primary key references public.unit_exercises(id) on delete cascade,
  answers jsonb not null
);

create table if not exists public.unit_results (
  exercise_id uuid not null references public.unit_exercises(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  attempts integer not null default 1,
  first_score numeric(3, 1) not null,
  first_seconds integer not null,
  first_at timestamptz not null default now(), -- so với hạn nộp để biết nộp muộn
  best_score numeric(3, 1) not null,
  updated_at timestamptz not null default now(),
  primary key (exercise_id, student_id)
);
create index if not exists unit_results_student_id_idx on public.unit_results (student_id);
-- [true, false, null], đúng sai từng câu ở lần làm đầu. null: câu đã được sửa sau khi em làm
alter table public.unit_results add column if not exists first_marks jsonb;

-- Câu học sinh đang làm sai, item đếm từ 1. Làm đúng lại thì xóa khỏi đây
create table if not exists public.unit_mistakes (
  exercise_id uuid not null references public.unit_exercises(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  item integer not null,
  wrong_at timestamptz not null default now(),
  primary key (exercise_id, student_id, item)
);
create index if not exists unit_mistakes_student_id_idx
  on public.unit_mistakes (student_id, wrong_at);

-- Lượt đang làm. Giờ bắt đầu do máy chủ ghi để học sinh không tự khai thời gian được
create table if not exists public.unit_attempts (
  exercise_id uuid not null references public.unit_exercises(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  started_at timestamptz not null default now(),
  primary key (exercise_id, student_id)
);
create index if not exists unit_attempts_student_id_idx on public.unit_attempts (student_id);

-- Lớp mà người đang đăng nhập được soạn bài, trả về chủ của kho bài
create or replace function private.units_owner(p_class_id uuid)
returns table (teacher_id uuid, grade smallint)
language plpgsql stable
set search_path = ''
as $$
begin
  if not public.is_class_staff(p_class_id) then
    raise exception 'NOT_CLASS_STAFF';
  end if;
  return query select c.teacher_id, c.grade from public.classes c
    where c.id = p_class_id and c.grade is not null;
  if not found then
    raise exception 'NO_GRADE';
  end if;
end;
$$;

create or replace function public.create_unit_topic(p_class_id uuid, p_name text)
returns uuid
language plpgsql
security definer set search_path = ''
as $$
declare
  new_id uuid;
begin
  insert into public.unit_topics (teacher_id, grade, name)
  select o.teacher_id, o.grade, trim(p_name) from private.units_owner(p_class_id) o
  returning id into new_id;
  return new_id;
end;
$$;

-- Chuyên đề còn bài thì không xóa được, tránh mất bài do bấm nhầm
create or replace function public.delete_unit_topic(p_topic_id uuid)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.unit_topics t
    where t.id = p_topic_id and public.is_units_staff(t.teacher_id, t.grade)
  ) then
    raise exception 'NOT_CLASS_STAFF';
  end if;
  if exists (select 1 from public.unit_exercises where topic_id = p_topic_id) then
    raise exception 'TOPIC_NOT_EMPTY';
  end if;
  delete from public.unit_topics where id = p_topic_id;
end;
$$;

-- p_exercise_id để trống là thêm bài mới. Sửa bài thì giữ nguyên Unit và dạng bài.
create or replace function public.save_unit_exercise(
  p_exercise_id uuid,
  p_class_id uuid,
  p_unit smallint,
  p_topic_id uuid,
  p_kind text,
  p_title text,
  p_intro text,
  p_questions jsonb,
  p_key jsonb,
  p_due_at timestamptz
)
returns uuid
language plpgsql
security definer set search_path = ''
as $$
declare
  owner record;
  saved_id uuid;
  meanings jsonb := '[]';
  old_questions jsonb;
  old_key jsonb;
  changed integer[];
begin
  select * into owner from private.units_owner(p_class_id);

  if jsonb_typeof(p_questions) is distinct from 'array'
    or jsonb_typeof(p_key) is distinct from 'array' then
    raise exception 'INVALID_QUESTIONS';
  end if;
  if jsonb_array_length(p_questions) not between 1 and 100
    or jsonb_array_length(p_key) <> jsonb_array_length(p_questions)
    or exists (
      select 1 from jsonb_array_elements(p_questions) q
      where char_length(coalesce(q->>'label', '')) not between 1 and 20
        or char_length(coalesce(q->>'text', '')) > 2000
        or jsonb_typeof(q->'options') is distinct from 'array'
    )
    or exists (
      select 1 from jsonb_array_elements(p_key) k
      where jsonb_typeof(k->'accepted') is distinct from 'array'
        or (p_kind = 'fix' and jsonb_typeof(k->'wrong') is distinct from 'array')
        or char_length(coalesce(k->>'explain', '')) > 2000
    ) then
    raise exception 'INVALID_QUESTIONS';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_key) k
    where jsonb_array_length(k->'accepted') = 0
      or (p_kind = 'fix' and jsonb_array_length(k->'wrong') = 0)
      or exists (
        select 1 from jsonb_array_elements_text(k->'accepted') a
        where private.normalize_answer(a) = '' or char_length(a) > 500
      )
  ) then
    raise exception 'INVALID_QUESTIONS';
  end if;

  if p_kind = 'match' then
    select jsonb_agg(m.meaning order by m.meaning) into meanings
    from (
      select distinct k->'accepted'->>0 as meaning from jsonb_array_elements(p_key) k
    ) m;
  elsif p_kind = 'collocation' then
    if jsonb_array_length(p_key) % 2 = 1 then
      raise exception 'INVALID_QUESTIONS';
    end if;
    select jsonb_agg(m.answer order by m.second_half, m.answer) into meanings
    from (
      select k.item->'accepted'->>0 as answer,
        k.n > jsonb_array_length(p_key) / 2 as second_half
      from jsonb_array_elements(p_key) with ordinality k(item, n)
    ) m;
  end if;

  if p_exercise_id is null then
    if p_topic_id is not null and not exists (
      select 1 from public.unit_topics
      where id = p_topic_id and teacher_id = owner.teacher_id and grade = owner.grade
    ) then
      raise exception 'TOPIC_NOT_FOUND';
    end if;
    insert into public.unit_exercises
      (teacher_id, grade, unit, topic_id, kind, title, intro, questions, choices, due_at)
    values (owner.teacher_id, owner.grade, p_unit, p_topic_id, p_kind, trim(p_title),
      trim(p_intro), p_questions, meanings, p_due_at)
    returning id into saved_id;
  else
    select e.questions, k.answers into old_questions, old_key
    from public.unit_exercises e
    join public.unit_exercise_keys k on k.exercise_id = e.id
    where e.id = p_exercise_id;

    update public.unit_exercises
    set title = trim(p_title), intro = trim(p_intro), questions = p_questions,
        choices = meanings, due_at = p_due_at
    where id = p_exercise_id and teacher_id = owner.teacher_id and grade = owner.grade
      and kind = p_kind
    returning id into saved_id;
    if saved_id is null then
      raise exception 'EXERCISE_NOT_FOUND';
    end if;

    -- Câu nào đổi đề hoặc đổi đáp án thì kết quả cũ của câu đó không còn đúng nữa
    select array_agg(n) into changed
    from generate_series(1, greatest(
      jsonb_array_length(old_questions), jsonb_array_length(p_questions))) n
    where old_questions->(n - 1) is distinct from p_questions->(n - 1)
      or old_key->(n - 1)->'accepted' is distinct from p_key->(n - 1)->'accepted'
      or old_key->(n - 1)->'wrong' is distinct from p_key->(n - 1)->'wrong';
    if changed is not null then
      delete from public.unit_mistakes
      where exercise_id = saved_id and item = any (changed);
      update public.unit_results r
      set first_marks = (
        select jsonb_agg(case when n = any (changed) then 'null'::jsonb
          else coalesce(r.first_marks->(n - 1), 'null'::jsonb) end order by n)
        from generate_series(1, jsonb_array_length(p_questions)) n
      )
      where r.exercise_id = saved_id and r.first_marks is not null;
    end if;
  end if;

  insert into public.unit_exercise_keys (exercise_id, answers) values (saved_id, p_key)
  on conflict (exercise_id) do update set answers = excluded.answers;
  return saved_id;
end;
$$;

-- Đặt cùng một hạn nộp cho mọi bài trong một Unit hoặc một chuyên đề
create or replace function public.set_unit_due(
  p_class_id uuid,
  p_unit smallint,
  p_topic_id uuid,
  p_due_at timestamptz
)
returns integer
language plpgsql
security definer set search_path = ''
as $$
declare
  owner record;
  changed integer;
begin
  select * into owner from private.units_owner(p_class_id);
  if (p_unit is null) = (p_topic_id is null) then
    raise exception 'INVALID_PLACE';
  end if;
  update public.unit_exercises
  set due_at = p_due_at
  where teacher_id = owner.teacher_id and grade = owner.grade
    and (unit = p_unit or topic_id = p_topic_id);
  get diagnostics changed = row_count;
  return changed;
end;
$$;

create or replace function public.delete_unit_exercise(p_exercise_id uuid)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.unit_exercises e
    where e.id = p_exercise_id and public.is_units_staff(e.teacher_id, e.grade)
  ) then
    raise exception 'NOT_CLASS_STAFF';
  end if;
  delete from public.unit_exercises where id = p_exercise_id;
end;
$$;

-- Bắt đầu tính giờ, trả về số giây đã trôi qua. Lần đầu tính vào bảng xếp hạng nên
-- thoát ra vào lại thì đồng hồ vẫn chạy tiếp; các lần sau được tính lại từ đầu.
create or replace function public.start_unit_exercise(p_exercise_id uuid)
returns integer
language plpgsql
security definer set search_path = ''
as $$
declare
  began timestamptz;
begin
  if not exists (
    select 1 from public.unit_exercises e
    where e.id = p_exercise_id and public.is_units_student(e.teacher_id, e.grade)
  ) then
    raise exception 'NOT_CLASS_MEMBER';
  end if;

  insert into public.unit_attempts as a (exercise_id, student_id)
  values (p_exercise_id, auth.uid())
  on conflict (exercise_id, student_id) do update
    set started_at = case when exists (
        select 1 from public.unit_results r
        where r.exercise_id = p_exercise_id and r.student_id = auth.uid()
      ) then now() else a.started_at end
  returning started_at into began;
  return floor(extract(epoch from now() - began));
end;
$$;

-- Bài tự luận: viết tắt hay viết đủ đều được (don't = do not), bỏ qua dấu câu giữa câu
create or replace function private.normalize_written(answer text)
returns text
language sql immutable
set search_path = ''
as $$
  select private.normalize_answer(regexp_replace(
    replace(replace(replace(replace(replace(replace(replace(replace(
      private.normalize_answer(answer),
      'won''t', 'will not'), 'can''t', 'can not'), 'cannot', 'can not'),
      'n''t', ' not'), '''re ', ' are '), '''ll ', ' will '), '''ve ', ' have '),
      'i''m ', 'i am '),
    '[.,;:!?"]', ' ', 'g'));
$$;

-- Chấm một câu. p_answer: "B", "in", riêng bài sửa lỗi là {"word": 1, "fix": "goes"}
create or replace function private.unit_answer_right(p_kind text, p_key jsonb, p_answer jsonb)
returns boolean
language sql immutable
set search_path = ''
as $$
  select exists (
    select 1
    from jsonb_array_elements_text(p_key->'accepted') a,
      lateral (select coalesce(
        case when p_kind = 'fix' then p_answer->>'fix' else p_answer #>> '{}' end, ''
      ) as given) g
    where private.normalize_answer(a) = private.normalize_answer(g.given)
      or (p_kind = 'written'
        and private.normalize_written(a) = private.normalize_written(g.given))
  ) and (p_kind <> 'fix' or coalesce(p_key->'wrong' @> (p_answer->'word'), false));
$$;

-- Chấm ngay và trả đáp án. Học sinh làm lại bao nhiêu lần cũng được, web nhớ điểm
-- lần đầu và điểm cao nhất.
-- p_answers: ["B", "in"], riêng bài sửa lỗi là [{"word": 1, "fix": "goes"}]
create or replace function public.submit_unit_exercise(p_exercise_id uuid, p_answers jsonb)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
  exercise public.unit_exercises;
  key jsonb;
  marks jsonb;
  correct integer;
  new_score numeric;
  took integer;
begin
  select * into exercise from public.unit_exercises where id = p_exercise_id;
  if exercise.id is null
    or not public.is_units_student(exercise.teacher_id, exercise.grade) then
    raise exception 'NOT_CLASS_MEMBER';
  end if;
  if jsonb_typeof(p_answers) is distinct from 'array'
    or jsonb_array_length(p_answers) <> exercise.question_count
    or char_length(p_answers::text) > 100000 then
    raise exception 'INVALID_ANSWERS';
  end if;

  delete from public.unit_attempts
  where exercise_id = p_exercise_id and student_id = auth.uid()
  returning greatest(1, floor(extract(epoch from now() - started_at))) into took;
  if took is null then
    raise exception 'NOT_STARTED';
  end if;

  select answers into key from public.unit_exercise_keys where exercise_id = p_exercise_id;

  select jsonb_agg(m.mark order by m.n), count(*) filter (where m.mark)
  into marks, correct
  from (
    select t.n, private.unit_answer_right(
      exercise.kind, t.item, p_answers->(t.n::integer - 1)) as mark
    from jsonb_array_elements(key) with ordinality t(item, n)
  ) m;

  new_score := round(correct * 10.0 / exercise.question_count, 1);
  insert into public.unit_results as r (exercise_id, student_id, first_score, first_seconds, best_score, first_marks)
  values (p_exercise_id, auth.uid(), new_score, took, new_score, marks)
  on conflict (exercise_id, student_id) do update
    set attempts = r.attempts + 1,
        best_score = greatest(r.best_score, excluded.best_score),
        updated_at = now();

  delete from public.unit_mistakes
  where exercise_id = p_exercise_id and student_id = auth.uid();
  insert into public.unit_mistakes (exercise_id, student_id, item)
  select p_exercise_id, auth.uid(), m.n
  from jsonb_array_elements(marks) with ordinality m(mark, n)
  where m.mark = 'false';

  return jsonb_build_object('score', new_score, 'correct', correct, 'seconds', took,
    'marks', marks, 'key', key);
end;
$$;

-- Một câu đứng riêng, tách khỏi bài. Bài nối thì đổi thành trắc nghiệm 4 đáp án, thứ tự
-- cố định theo từng câu để không lộ đáp án. Nối V với N thì ghi thêm nghĩa của cụm từ,
-- vì một động từ có thể đi được với nhiều danh từ.
create or replace function private.unit_question(
  p_exercise public.unit_exercises, p_key jsonb, p_item integer)
returns jsonb
language plpgsql immutable
set search_path = ''
as $$
declare
  question jsonb := p_exercise.questions->(p_item - 1);
  half integer := p_exercise.question_count / 2;
  answer text := p_key->(p_item - 1)->'accepted'->>0;
  pool jsonb := p_exercise.choices;
  options jsonb;
begin
  if p_exercise.kind not in ('match', 'collocation') then
    return question;
  end if;
  if p_exercise.kind = 'collocation' then
    select jsonb_agg(c.choice order by c.n) into pool
    from jsonb_array_elements(p_exercise.choices) with ordinality c(choice, n)
    where (c.n > half) = (p_item > half);
    question := jsonb_set(question, '{text}', to_jsonb(
      (question->>'text') || case when p_item > half
        then ' ' || (p_key->(p_item - half - 1)->'accepted'->>0)
        else ' ___ (' || (p_key->(p_item + half - 1)->'accepted'->>0) || ')' end));
  end if;
  select jsonb_agg(o.choice order by md5(p_exercise.id::text || p_item || 'x' || o.choice))
  into options
  from (
    select answer as choice
    union all
    (select c from jsonb_array_elements_text(pool) c
      where c <> answer
      order by md5(p_exercise.id::text || p_item || c)
      limit 3)
  ) o;
  return jsonb_set(question, '{options}', options);
end;
$$;

-- Các câu học sinh đang làm sai trong lớp này, câu sai lâu nhất ra trước, mỗi lượt 10 câu
create or replace function public.my_unit_mistakes(p_class_id uuid)
returns table (
  exercise_id uuid,
  item integer,
  unit smallint,
  topic text,
  kind text,
  question jsonb
)
language sql stable
security definer set search_path = ''
as $$
  select e.id, m.item, e.unit, t.name, e.kind, private.unit_question(e, k.answers, m.item)
  from public.classes c
  join public.unit_exercises e on e.teacher_id = c.teacher_id and e.grade = c.grade
  join public.unit_exercise_keys k on k.exercise_id = e.id
  join public.unit_mistakes m on m.exercise_id = e.id and m.student_id = auth.uid()
  left join public.unit_topics t on t.id = e.topic_id
  where c.id = p_class_id and public.is_class_member(p_class_id)
  order by m.wrong_at, e.unit, e.created_at, e.id, m.item
  limit 10;
$$;

create or replace function public.count_unit_mistakes(p_class_id uuid)
returns integer
language sql stable
security definer set search_path = ''
as $$
  select count(*)::integer
  from public.classes c
  join public.unit_exercises e on e.teacher_id = c.teacher_id and e.grade = c.grade
  join public.unit_mistakes m on m.exercise_id = e.id and m.student_id = auth.uid()
  where c.id = p_class_id and public.is_class_member(p_class_id);
$$;

-- Làm lại một câu từng sai. Đúng thì bỏ khỏi danh sách, sai thì xếp xuống cuối.
-- Chỉ trả đáp án của câu em đã làm sai, tức là câu em đã được xem đáp án rồi.
create or replace function public.review_unit_mistake(
  p_exercise_id uuid, p_item integer, p_answer jsonb)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
  exercise public.unit_exercises;
  answer_key jsonb;
  is_right boolean;
begin
  select * into exercise from public.unit_exercises where id = p_exercise_id;
  if exercise.id is null
    or not public.is_units_student(exercise.teacher_id, exercise.grade) then
    raise exception 'NOT_CLASS_MEMBER';
  end if;
  if char_length(coalesce(p_answer::text, '')) not between 1 and 2000 then
    raise exception 'INVALID_ANSWERS';
  end if;
  perform 1 from public.unit_mistakes
  where exercise_id = p_exercise_id and student_id = auth.uid() and item = p_item
  for update;
  if not found then
    raise exception 'MISTAKE_NOT_FOUND';
  end if;

  select answers->(p_item - 1) into answer_key
  from public.unit_exercise_keys where exercise_id = p_exercise_id;
  is_right := private.unit_answer_right(exercise.kind, answer_key, p_answer);
  if is_right then
    delete from public.unit_mistakes
    where exercise_id = p_exercise_id and student_id = auth.uid() and item = p_item;
  else
    update public.unit_mistakes set wrong_at = now()
    where exercise_id = p_exercise_id and student_id = auth.uid() and item = p_item;
  end if;
  return jsonb_build_object('right', is_right, 'key', answer_key);
end;
$$;

-- Các câu cả lớp hay sai ở lần làm đầu, câu nhiều em sai nhất ra trước.
-- p_exercise_id để trống là xem mọi bài.
create or replace function public.unit_hard_questions(
  p_class_id uuid, p_exercise_id uuid default null, p_limit integer default 10)
returns table (
  exercise_id uuid,
  item integer,
  unit smallint,
  topic text,
  kind text,
  title text,
  question jsonb,
  answer_key jsonb,
  wrong integer,
  total integer,
  names text
)
language plpgsql stable
security definer set search_path = ''
as $$
begin
  if not public.is_class_staff(p_class_id) then
    raise exception 'NOT_CLASS_STAFF';
  end if;
  return query
  select e.id, h.item, e.unit, t.name, e.kind, e.title,
    private.unit_question(e, k.answers, h.item), k.answers->(h.item - 1),
    h.wrong, h.total, h.names
  from (
    select r.exercise_id, m.n::integer as item,
      (count(*) filter (where m.mark = 'false'))::integer as wrong,
      count(*)::integer as total,
      string_agg(coalesce(p.full_name, p.email), ', ' order by p.full_name)
        filter (where m.mark = 'false') as names
    from public.classes c
    join public.class_members cm on cm.class_id = c.id
    join public.profiles p on p.id = cm.student_id
    join public.unit_exercises x on x.teacher_id = c.teacher_id and x.grade = c.grade
      and (p_exercise_id is null or x.id = p_exercise_id)
    join public.unit_results r on r.exercise_id = x.id and r.student_id = cm.student_id
    cross join lateral jsonb_array_elements(r.first_marks) with ordinality m(mark, n)
    where c.id = p_class_id and m.mark <> 'null'
    group by r.exercise_id, m.n
  ) h
  join public.unit_exercises e on e.id = h.exercise_id
  join public.unit_exercise_keys k on k.exercise_id = e.id
  left join public.unit_topics t on t.id = e.topic_id
  where h.wrong > 0
  order by h.wrong desc, h.wrong::numeric / h.total desc, e.unit, e.created_at, e.id, h.item
  limit least(p_limit, 50);
end;
$$;

-- Bảng xếp hạng chung của mọi lớp dùng chung kho bài. Tính theo lần làm đầu tiên vì
-- nộp xong là thấy đáp án. Chỉ trả về họ tên và lớp, không có email.
-- p_months_ago: 0 là tháng này, 1 là tháng trước, để trống là từ trước đến nay.
drop function if exists public.unit_leaderboard(uuid);
create or replace function public.unit_leaderboard(
  p_class_id uuid, p_months_ago integer default null)
returns table (
  place integer,
  full_name text,
  class_names text,
  points numeric,
  seconds integer,
  exercises integer,
  is_me boolean
)
language plpgsql stable
security definer set search_path = ''
as $$
begin
  if not public.is_class_staff(p_class_id) and not public.is_class_member(p_class_id) then
    raise exception 'NOT_CLASS_MEMBER';
  end if;
  return query
  with target as (
    select c.teacher_id, c.grade from public.classes c
    where c.id = p_class_id and c.grade is not null
  ), students as (
    select m.student_id, string_agg(c.name, ', ' order by c.name) as class_names
    from target t
    join public.classes c on c.teacher_id = t.teacher_id and c.grade = t.grade
      and c.deleted_at is null
    join public.class_members m on m.class_id = c.id
    group by m.student_id
  ), totals as (
    select r.student_id, sum(r.first_score) as points,
      sum(r.first_seconds)::integer as seconds, count(*)::integer as exercises
    from target t
    join public.unit_exercises e on e.teacher_id = t.teacher_id and e.grade = t.grade
    join public.unit_results r on r.exercise_id = e.id
    where p_months_ago is null
      or date_trunc('month', r.first_at at time zone 'Asia/Ho_Chi_Minh')
        = date_trunc('month', now() at time zone 'Asia/Ho_Chi_Minh')
          - make_interval(months => p_months_ago)
    group by r.student_id
  )
  select (rank() over (order by t.points desc, t.seconds))::integer, p.full_name,
    s.class_names, t.points, t.seconds, t.exercises, s.student_id = auth.uid()
  from students s
  join totals t on t.student_id = s.student_id
  join public.profiles p on p.id = s.student_id
  order by 1, 2;
end;
$$;

alter table public.unit_topics enable row level security;
alter table public.unit_exercises enable row level security;
alter table public.unit_exercise_keys enable row level security;
alter table public.unit_results enable row level security;
alter table public.unit_attempts enable row level security;
alter table public.unit_mistakes enable row level security;

revoke all on public.unit_topics, public.unit_exercises, public.unit_exercise_keys,
  public.unit_results, public.unit_attempts, public.unit_mistakes from anon, authenticated;
grant select on public.unit_topics, public.unit_exercises, public.unit_exercise_keys,
  public.unit_results to authenticated;

revoke execute on function
  public.set_class_grade(uuid, smallint),
  public.is_units_staff(uuid, smallint),
  public.is_units_student(uuid, smallint),
  public.create_unit_topic(uuid, text),
  public.delete_unit_topic(uuid),
  public.save_unit_exercise(uuid, uuid, smallint, uuid, text, text, text, jsonb, jsonb, timestamptz),
  public.delete_unit_exercise(uuid),
  public.set_unit_due(uuid, smallint, uuid, timestamptz),
  public.start_unit_exercise(uuid),
  public.submit_unit_exercise(uuid, jsonb),
  public.my_unit_mistakes(uuid),
  public.count_unit_mistakes(uuid),
  public.review_unit_mistake(uuid, integer, jsonb),
  public.unit_hard_questions(uuid, uuid, integer),
  public.unit_leaderboard(uuid, integer)
from public, anon;
grant execute on function
  public.set_class_grade(uuid, smallint),
  public.is_units_staff(uuid, smallint),
  public.is_units_student(uuid, smallint),
  public.create_unit_topic(uuid, text),
  public.delete_unit_topic(uuid),
  public.save_unit_exercise(uuid, uuid, smallint, uuid, text, text, text, jsonb, jsonb, timestamptz),
  public.delete_unit_exercise(uuid),
  public.set_unit_due(uuid, smallint, uuid, timestamptz),
  public.start_unit_exercise(uuid),
  public.submit_unit_exercise(uuid, jsonb),
  public.my_unit_mistakes(uuid),
  public.count_unit_mistakes(uuid),
  public.review_unit_mistake(uuid, integer, jsonb),
  public.unit_hard_questions(uuid, uuid, integer),
  public.unit_leaderboard(uuid, integer)
to authenticated;

drop policy if exists "Staff and members can view topics" on public.unit_topics;
create policy "Staff and members can view topics"
  on public.unit_topics for select to authenticated
  using (public.is_units_staff(teacher_id, grade) or public.is_units_student(teacher_id, grade));

drop policy if exists "Staff and members can view unit exercises" on public.unit_exercises;
create policy "Staff and members can view unit exercises"
  on public.unit_exercises for select to authenticated
  using (public.is_units_staff(teacher_id, grade) or public.is_units_student(teacher_id, grade));

drop policy if exists "Staff can view unit keys" on public.unit_exercise_keys;
create policy "Staff can view unit keys"
  on public.unit_exercise_keys for select to authenticated
  using (exists (
    select 1 from public.unit_exercises e
    where e.id = exercise_id and public.is_units_staff(e.teacher_id, e.grade)
  ));

drop policy if exists "Staff and self can view unit results" on public.unit_results;
create policy "Staff and self can view unit results"
  on public.unit_results for select to authenticated
  using (student_id = auth.uid() or (
    public.is_my_student(student_id) and exists (
      select 1 from public.unit_exercises e
      where e.id = exercise_id and public.is_units_staff(e.teacher_id, e.grade)
    )
  ));

-- ===== Thông báo trên web cho học sinh =====
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  class_id uuid not null references public.classes(id) on delete cascade,
  -- redo và warning là việc em cần làm, hiện chữ đỏ
  kind text not null,
  message text not null,
  path text not null,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('new', 'feedback', 'redo', 'warning', 'announcement'));
create index if not exists notifications_user_id_idx
  on public.notifications (user_id, created_at desc);
create index if not exists notifications_path_idx on public.notifications (path);
alter table public.notifications enable row level security;
revoke all on public.notifications from anon, authenticated;
grant select on public.notifications to authenticated;

drop policy if exists "Notifications: own" on public.notifications;
create policy "Notifications: own"
  on public.notifications for select to authenticated
  using (user_id = auth.uid() and public.is_class_member(class_id));

-- Bỏ trống p_id là đánh dấu đã đọc hết
create or replace function public.mark_notifications_read(p_id uuid default null)
returns void
language sql
security definer set search_path = ''
as $$
  update public.notifications set read_at = now()
  where user_id = auth.uid() and read_at is null and (p_id is null or id = p_id);
$$;
revoke execute on function public.mark_notifications_read(uuid) from public, anon;
grant execute on function public.mark_notifications_read(uuid) to authenticated;

create or replace function private.notify_new_work()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  insert into public.notifications (user_id, class_id, kind, message, path)
  select m.student_id, new.class_id, 'new',
    case when tg_table_name = 'lessons' then 'Bài Luyện nói mới: ' else 'Bài tập mới: ' end || new.title,
    case when tg_table_name = 'lessons' then '/student/speaking/' else '/student/homework/' end || new.id
  from public.class_members m where m.class_id = new.class_id;
  return null;
end;
$$;

-- Xóa bài thì bỏ luôn thông báo, để học sinh không bấm vào trang trống
create or replace function private.forget_deleted_work()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  delete from public.notifications
  where path = case when tg_table_name = 'lessons' then '/student/speaking/' else '/student/homework/' end || old.id;
  return null;
end;
$$;

-- Giáo viên hay thêm nhiều bài một lúc: em chưa đọc thì gộp thành một thông báo cho cả Unit
create or replace function private.notify_new_unit_work()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
declare
  place text;
  query text;
begin
  if new.unit is not null then
    place := 'Unit ' || new.unit;
    query := '&unit=' || new.unit;
  else
    select 'Chuyên đề ' || name into place from public.unit_topics where id = new.topic_id;
    query := '&topic=' || new.topic_id;
  end if;

  with target as (
    select m.student_id, m.class_id, '/student/units?class=' || m.class_id || query as path
    from public.class_members m
    join public.classes c on c.id = m.class_id
    where c.teacher_id = new.teacher_id and c.grade = new.grade and c.deleted_at is null
  ), merged as (
    update public.notifications n set created_at = now()
    from target t
    where n.user_id = t.student_id and n.path = t.path and n.read_at is null
    returning n.user_id, n.path
  )
  insert into public.notifications (user_id, class_id, kind, message, path)
  select t.student_id, t.class_id, 'new', place || ' có bài mới', t.path
  from target t
  where not exists (
    select 1 from merged where merged.user_id = t.student_id and merged.path = t.path
  );
  return null;
end;
$$;

-- Bài tự chấm lúc học sinh nộp thì không cần báo
create or replace function private.notify_graded()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  if new.graded_at is not null
    -- Trả bài cho em sửa thì đã có thông báo riêng
    and new.returned_at is not distinct from old.returned_at
    and auth.uid() is distinct from new.student_id
    and (old.graded_at is null
      or (old.score, old.feedback) is distinct from (new.score, new.feedback)) then
    insert into public.notifications (user_id, class_id, kind, message, path)
    select new.student_id, a.class_id, 'feedback', 'Giáo viên đã chấm bài: ' || a.title,
      '/student/homework/' || a.id
    from public.assignments a where a.id = new.assignment_id;
  end if;
  return null;
end;
$$;

create or replace function private.notify_warning()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  insert into public.notifications (user_id, class_id, kind, message, path)
  select new.student_id, a.class_id, 'warning',
    'Cảnh báo lần ' || new.number || ': em ' || case private.homework_state(a.id, new.student_id)
      when 'late' then 'hoàn thành muộn'
      when 'overdue' then 'chưa hoàn thành'
      else 'chưa nộp'
    end || ' bài ' || a.title,
    '/student/homework/' || a.id
  from public.assignments a where a.id = new.assignment_id;
  return null;
end;
$$;

-- Rời lớp thì không còn mở được bài của lớp
create or replace function private.forget_left_class()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  delete from public.notifications where user_id = old.student_id and class_id = old.class_id;
  return null;
end;
$$;

create or replace trigger notify_new_lesson after insert on public.lessons
  for each row execute function private.notify_new_work();
create or replace trigger notify_new_assignment after insert on public.assignments
  for each row execute function private.notify_new_work();
create or replace trigger forget_deleted_lesson after delete on public.lessons
  for each row execute function private.forget_deleted_work();
create or replace trigger forget_deleted_assignment after delete on public.assignments
  for each row execute function private.forget_deleted_work();
create or replace trigger notify_new_unit_exercise after insert on public.unit_exercises
  for each row execute function private.notify_new_unit_work();
create or replace trigger notify_graded after update on public.submissions
  for each row execute function private.notify_graded();
create or replace trigger notify_warning after insert on public.homework_warnings
  for each row execute function private.notify_warning();
create or replace trigger forget_left_class after delete on public.class_members
  for each row execute function private.forget_left_class();

-- ===== Hạn giáo viên nhận xét bài =====
alter table public.lessons add column if not exists review_due_at timestamptz;
alter table public.assignments add column if not exists review_due_at timestamptz;

-- p_due_at = null là bỏ hạn
create or replace function public.set_review_due(p_kind text, p_id uuid, p_due_at timestamptz)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if p_kind = 'lesson' and public.is_lesson_staff(p_id) then
    update public.lessons set review_due_at = p_due_at where id = p_id;
  elsif p_kind = 'homework' and public.is_assignment_staff(p_id) then
    update public.assignments set review_due_at = p_due_at where id = p_id;
  else
    raise exception 'NOT_CLASS_STAFF';
  end if;
end;
$$;

-- Các bài đã đặt hạn nhận xét mà còn học sinh đang chờ
create or replace function public.review_reminders()
returns table (kind text, id uuid, title text, class_name text, review_due_at timestamptz, waiting integer)
language sql stable
security definer set search_path = ''
as $$
  select * from (
    select 'lesson', l.id, l.title, c.name, l.review_due_at, (
      select count(*)::integer from public.class_members m
      where m.class_id = l.class_id
        and exists (
          select 1 from public.recordings r
          where r.lesson_id = l.id and r.student_id = m.student_id
        )
        and (
          not exists (
            select 1 from public.speaking_comments k
            where k.lesson_id = l.id and k.student_id = m.student_id
          )
          or exists (
            select 1 from public.speaking_comments k
            join public.recordings r using (lesson_id, student_id, sentence)
            where k.lesson_id = l.id and k.student_id = m.student_id
              and r.saved_at > k.updated_at
          )
        )
    )
    from public.lessons l join public.classes c on c.id = l.class_id
    where l.review_due_at is not null and public.is_class_staff(l.class_id)
    union all
    select 'homework', a.id, a.title, c.name, a.review_due_at, (
      select count(*)::integer from public.submissions s
      join public.class_members m on m.class_id = a.class_id and m.student_id = s.student_id
      where s.assignment_id = a.id and s.graded_at is null and s.returned_at is null
    )
    from public.assignments a join public.classes c on c.id = a.class_id
    where a.review_due_at is not null and public.is_class_staff(a.class_id)
  ) as due (kind, id, title, class_name, review_due_at, waiting)
  where due.waiting > 0
  order by due.review_due_at;
$$;

revoke execute on function
  public.set_review_due(text, uuid, timestamptz), public.review_reminders()
from public, anon;
grant execute on function
  public.set_review_due(text, uuid, timestamptz), public.review_reminders()
to authenticated;

-- ===== Thẻ từ vựng của lớp =====
-- words: [{"word": "polite", "ipa": "pəˈlaɪt", "meaning": "lịch sự"}], ipa có thể trống
create table if not exists public.vocab_sets (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  words jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists vocab_sets_class_id_idx
  on public.vocab_sets (class_id, created_at desc);
-- Để trang danh sách không phải tải hết các từ chỉ để đếm
alter table public.vocab_sets add column if not exists word_count integer
  generated always as (jsonb_array_length(words)) stored;

-- Thẻ riêng của từng học sinh: từ em đã ôn trong bộ của lớp, và từ em tự lưu vào sổ (saved).
-- box: số lần nhớ liên tiếp, càng cao thì càng lâu mới phải ôn lại.
create table if not exists public.word_cards (
  student_id uuid not null references public.profiles(id) on delete cascade,
  word text not null check (char_length(word) between 1 and 100),
  ipa text not null default '' check (char_length(ipa) <= 100),
  meaning text not null check (char_length(meaning) between 1 and 500),
  saved boolean not null default false,
  box smallint not null default 0 check (box between 0 and 6),
  due_on date not null,
  created_at timestamptz not null default now(),
  primary key (student_id, word)
);
create index if not exists word_cards_due_idx on public.word_cards (student_id, due_on);

-- due_at: hạn học bộ từ, trống là không có hạn. reviewed_at: lần ôn gần nhất, trống là em mới
-- lưu từ chứ chưa ôn. misses: số lần em trả lời sai hoặc bấm chưa nhớ.
alter table public.vocab_sets add column if not exists due_at timestamptz;
alter table public.word_cards add column if not exists reviewed_at timestamptz;
alter table public.word_cards add column if not exists misses integer not null default 0;
-- Từ đã ôn trước khi có cột này
update public.word_cards set reviewed_at = created_at
where reviewed_at is null and (box > 0 or not saved);

-- Bộ từ riêng của từng học sinh: em tự tạo, hoặc web tự gom từ em lưu khi làm một bài (assignment_id)
create table if not exists public.student_word_sets (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  assignment_id uuid references public.assignments(id) on delete set null,
  title text not null check (char_length(title) between 1 and 200),
  words jsonb not null,
  word_count integer generated always as (jsonb_array_length(words)) stored,
  created_at timestamptz not null default now(),
  unique (student_id, assignment_id)
);

-- Mỗi bộ từ 1 đến 200 từ, từ nào cũng phải có nghĩa
create or replace function private.check_words(p_words jsonb)
returns void
language plpgsql immutable
set search_path = ''
as $$
begin
  if jsonb_typeof(p_words) is distinct from 'array' then
    raise exception 'INVALID_WORDS';
  end if;
  if jsonb_array_length(p_words) not between 1 and 200 or exists (
    select 1 from jsonb_array_elements(p_words) w
    where char_length(coalesce(trim(w->>'word'), '')) not between 1 and 100
      or char_length(coalesce(w->>'ipa', '')) > 100
      or char_length(coalesce(trim(w->>'meaning'), '')) not between 1 and 500
  ) then
    raise exception 'INVALID_WORDS';
  end if;
end;
$$;

-- Bỏ trống p_id là tạo bộ mới
create or replace function public.save_vocab_set(
  p_id uuid, p_class_id uuid, p_title text, p_words jsonb
)
returns uuid
language plpgsql
security definer set search_path = ''
as $$
declare
  target_id uuid := p_id;
begin
  if not public.is_class_staff(p_class_id) then
    raise exception 'NOT_CLASS_STAFF';
  end if;
  perform private.check_words(p_words);

  if p_id is null then
    insert into public.vocab_sets (class_id, title, words)
    values (p_class_id, trim(p_title), p_words) returning id into target_id;
    insert into public.notifications (user_id, class_id, kind, message, path)
    select student_id, class_id, 'new', 'Từ vựng mới: ' || trim(p_title),
      '/student/vocabulary/' || target_id
    from public.class_members where class_id = p_class_id;
  else
    update public.vocab_sets set title = trim(p_title), words = p_words
    where id = p_id and class_id = p_class_id;
    if not found then
      raise exception 'SET_NOT_FOUND';
    end if;
  end if;
  return target_id;
end;
$$;

create or replace function public.delete_vocab_set(p_id uuid)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  delete from public.vocab_sets where id = p_id and public.is_class_staff(class_id);
  if not found then
    raise exception 'NOT_CLASS_STAFF';
  end if;
  delete from public.notifications where path = '/student/vocabulary/' || p_id;
end;
$$;

create or replace function private.today()
returns date
language sql stable
set search_path = ''
as $$
  select (now() at time zone 'Asia/Ho_Chi_Minh')::date;
$$;

-- Chỉ tài khoản học sinh có sổ từ, đủ 5000 từ thì không thêm từ mới được nữa
create or replace function private.check_word_owner(p_word text)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.profiles where id = auth.uid() and role = 'student'
  ) then
    raise exception 'NOT_STUDENT';
  end if;
  if (select count(*) from public.word_cards where student_id = auth.uid()) >= 5000
    and not exists (
      select 1 from public.word_cards
      where student_id = auth.uid() and word = lower(trim(p_word))
    )
  then
    raise exception 'TOO_MANY_WORDS';
  end if;
end;
$$;

-- Lưu khi đang làm bài nào thì từ vào luôn bộ mang tên bài đó
drop function if exists public.save_word(text, text, text);
create or replace function public.save_word(
  p_word text, p_ipa text, p_meaning text, p_assignment_id uuid default null
)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  target_word constant text := lower(trim(p_word));
  set_title text;
begin
  perform private.check_word_owner(p_word);
  insert into public.word_cards (student_id, word, ipa, meaning, saved, due_on)
  values (auth.uid(), target_word, coalesce(p_ipa, ''), trim(p_meaning), true,
    private.today())
  on conflict (student_id, word) do update set saved = true;

  if p_assignment_id is null then
    return;
  end if;
  select left(title, 200) into set_title from public.assignments
  where id = p_assignment_id and public.is_class_member(class_id);
  if set_title is null then
    raise exception 'ASSIGNMENT_NOT_FOUND';
  end if;
  insert into public.student_word_sets as s (student_id, assignment_id, title, words)
  values (auth.uid(), p_assignment_id, set_title, jsonb_build_array(jsonb_build_object(
    'word', target_word, 'ipa', coalesce(p_ipa, ''), 'meaning', trim(p_meaning))))
  on conflict (student_id, assignment_id) do update set words = s.words || excluded.words
  where s.word_count < 200 and not exists (
    select 1 from jsonb_array_elements(s.words) w where lower(w->>'word') = target_word
  );
end;
$$;

-- Bỏ khỏi sổ và khỏi các bộ gom từ bài học. Bộ em tự tạo thì giữ nguyên.
-- Từ có trong bộ của lớp thì lần ôn sau vẫn hiện lại.
create or replace function public.remove_word(p_word text)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  target_word constant text := lower(trim(p_word));
begin
  delete from public.word_cards where student_id = auth.uid() and word = target_word;
  update public.student_word_sets set words = coalesce((
    select jsonb_agg(w order by place)
    from jsonb_array_elements(words) with ordinality as item (w, place)
    where lower(w->>'word') <> target_word
  ), '[]')
  where student_id = auth.uid() and assignment_id is not null and exists (
    select 1 from jsonb_array_elements(words) w where lower(w->>'word') = target_word
  );
  delete from public.student_word_sets
  where student_id = auth.uid() and assignment_id is not null and word_count = 0;
end;
$$;

-- Bộ từ em tự tạo hoặc sửa. Bỏ trống p_id là tạo bộ mới.
create or replace function public.save_word_set(p_id uuid, p_title text, p_words jsonb)
returns uuid
language plpgsql
security definer set search_path = ''
as $$
declare
  target_id uuid := p_id;
begin
  if not exists (
    select 1 from public.profiles where id = auth.uid() and role = 'student'
  ) then
    raise exception 'NOT_STUDENT';
  end if;
  perform private.check_words(p_words);
  if p_id is null then
    if (select count(*) from public.student_word_sets where student_id = auth.uid()) >= 500 then
      raise exception 'TOO_MANY_SETS';
    end if;
    insert into public.student_word_sets (student_id, title, words)
    values (auth.uid(), trim(p_title), p_words) returning id into target_id;
  else
    update public.student_word_sets set title = trim(p_title), words = p_words
    where id = p_id and student_id = auth.uid();
    if not found then
      raise exception 'SET_NOT_FOUND';
    end if;
  end if;
  return target_id;
end;
$$;

-- Từ đã lưu vẫn còn trong sổ
create or replace function public.delete_word_set(p_id uuid)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  delete from public.student_word_sets where id = p_id and student_id = auth.uid();
  if not found then
    raise exception 'SET_NOT_FOUND';
  end if;
end;
$$;

alter table public.student_word_sets enable row level security;
revoke all on public.student_word_sets from anon, authenticated;
grant select on public.student_word_sets to authenticated;
drop policy if exists "Student word sets: own" on public.student_word_sets;
create policy "Student word sets: own"
  on public.student_word_sets for select to authenticated
  using (student_id = auth.uid());
revoke execute on function private.check_words(jsonb) from public, anon, authenticated;
revoke execute on function
  public.save_word(text, text, text, uuid), public.remove_word(text),
  public.save_word_set(uuid, text, jsonb), public.delete_word_set(uuid)
from public, anon;
grant execute on function
  public.save_word(text, text, text, uuid), public.remove_word(text),
  public.save_word_set(uuid, text, jsonb), public.delete_word_set(uuid)
to authenticated;

-- ===== Chuỗi ngày học =====
-- Có dòng = hôm đó em có làm bài hoặc ôn từ, ở bất kỳ lớp nào
create table if not exists public.study_days (
  student_id uuid not null references public.profiles(id) on delete cascade,
  day date not null,
  primary key (student_id, day)
);

create or replace function private.mark_study_day()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  -- Giáo viên chấm hoặc sửa bài thì không tính là em học
  if auth.uid() = new.student_id then
    insert into public.study_days (student_id, day)
    values (new.student_id, private.today()) on conflict do nothing;
  end if;
  return null;
end;
$$;

drop trigger if exists mark_study_day on public.submissions;
create trigger mark_study_day after insert or update on public.submissions
  for each row execute function private.mark_study_day();
drop trigger if exists mark_study_day on public.script_practices;
create trigger mark_study_day after insert or update on public.script_practices
  for each row execute function private.mark_study_day();
drop trigger if exists mark_study_day on public.recordings;
create trigger mark_study_day after insert or update on public.recordings
  for each row execute function private.mark_study_day();
drop trigger if exists mark_study_day on public.unit_results;
create trigger mark_study_day after insert or update on public.unit_results
  for each row execute function private.mark_study_day();

-- Các ngày đã học trước khi có chức năng này
insert into public.study_days (student_id, day)
select student_id, (at at time zone 'Asia/Ho_Chi_Minh')::date from (
  select student_id, submitted_at from public.submissions
  union all select student_id, saved_at from public.recordings
  union all select student_id, first_at from public.unit_results
) as past (student_id, at)
on conflict do nothing;

-- Em tự bấm nhớ hay chưa nhớ. Nhớ thì 1, 3, 7, 14, 30 rồi 60 ngày sau ôn lại,
-- chưa nhớ thì mai ôn lại từ đầu. Ôn thêm khi chưa tới ngày thì không tăng.
create or replace function public.review_word(
  p_word text, p_ipa text, p_meaning text, p_known boolean
)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  today constant date := private.today();
  waits constant integer[] := array[1, 3, 7, 14, 30, 60];
begin
  perform private.check_word_owner(p_word);
  insert into public.word_cards as c
    (student_id, word, ipa, meaning, box, due_on, reviewed_at, misses)
  values (auth.uid(), lower(trim(p_word)), coalesce(p_ipa, ''), trim(p_meaning),
    case when p_known then 1 else 0 end, today + 1, now(),
    case when p_known then 0 else 1 end)
  on conflict (student_id, word) do update set
    ipa = excluded.ipa,
    meaning = excluded.meaning,
    reviewed_at = now(),
    misses = c.misses + excluded.misses,
    box = case
      when not p_known then 0
      when c.due_on > today then c.box
      else least(c.box + 1, 6) end,
    due_on = case
      when not p_known then today + 1
      when c.due_on > today then c.due_on
      else today + waits[least(c.box + 1, 6)] end;
  insert into public.study_days (student_id, day)
  values (auth.uid(), today) on conflict do nothing;
end;
$$;

-- current_days: chuỗi đang giữ, hôm nay chưa học thì tính đến hôm qua
create or replace function public.my_streak()
returns table (current_days integer, longest_days integer, studied_today boolean)
language sql stable
security definer set search_path = ''
as $$
  with runs as (
    select count(*)::integer as days, max(day) as last_day
    from (
      select day, day - (row_number() over (order by day))::integer as run
      from public.study_days where student_id = auth.uid()
    ) numbered
    group by run
  )
  select
    coalesce(max(days) filter (where last_day >= private.today() - 1), 0),
    coalesce(max(days), 0),
    coalesce(bool_or(last_day = private.today()), false)
  from runs;
$$;

alter table public.vocab_sets enable row level security;
alter table public.word_cards enable row level security;
alter table public.study_days enable row level security;
revoke all on public.vocab_sets, public.word_cards, public.study_days from anon, authenticated;
grant select on public.vocab_sets, public.word_cards to authenticated;

drop policy if exists "Vocabulary: class" on public.vocab_sets;
create policy "Vocabulary: class"
  on public.vocab_sets for select to authenticated
  using (public.is_class_staff(class_id) or public.is_class_member(class_id));
drop policy if exists "Word cards: own" on public.word_cards;
create policy "Word cards: own"
  on public.word_cards for select to authenticated
  using (student_id = auth.uid());

revoke execute on function
  public.save_vocab_set(uuid, uuid, text, jsonb), public.delete_vocab_set(uuid),
  public.review_word(text, text, text, boolean), public.my_streak()
from public, anon;
grant execute on function
  public.save_vocab_set(uuid, uuid, text, jsonb), public.delete_vocab_set(uuid),
  public.review_word(text, text, text, boolean), public.my_streak()
to authenticated;

-- ===== Ảnh học sinh tự chèn vào thẻ từ =====
-- Mỗi em một ảnh cho một từ, chỉ em đó thấy, dùng chung ở mọi bộ có từ này
create table if not exists public.word_images (
  student_id uuid not null references public.profiles(id) on delete cascade,
  word text not null check (char_length(word) between 1 and 100),
  path text not null,
  primary key (student_id, word)
);

-- Bỏ trống p_path là gỡ ảnh. Trả về ảnh cũ để web dọn khỏi kho.
create or replace function public.set_word_image(p_word text, p_path text)
returns text
language plpgsql
security definer set search_path = ''
as $$
declare
  target_word constant text := lower(trim(p_word));
  old_path text;
begin
  if not exists (
    select 1 from public.profiles where id = auth.uid() and role = 'student'
  ) then
    raise exception 'NOT_STUDENT';
  end if;
  delete from public.word_images
  where student_id = auth.uid() and word = target_word returning path into old_path;
  if p_path is not null then
    if p_path !~ ('^' || auth.uid() || '/[0-9a-f-]{36}\.jpg$') then
      raise exception 'INVALID_PATH';
    end if;
    -- Web tải tối đa 1000 dòng một lần
    if (select count(*) from public.word_images where student_id = auth.uid()) >= 1000 then
      raise exception 'TOO_MANY_IMAGES';
    end if;
    insert into public.word_images (student_id, word, path)
    values (auth.uid(), target_word, p_path);
  end if;
  return nullif(old_path, p_path);
end;
$$;

alter table public.word_images enable row level security;
revoke all on public.word_images from anon, authenticated;
grant select on public.word_images to authenticated;
drop policy if exists "Word images: own" on public.word_images;
create policy "Word images: own"
  on public.word_images for select to authenticated
  using (student_id = auth.uid());
revoke execute on function public.set_word_image(text, text) from public, anon;
grant execute on function public.set_word_image(text, text) to authenticated;

-- Kho ảnh (riêng tư): <học sinh>/<tên>.jpg, web đã thu nhỏ trước khi gửi
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('word-images', 'word-images', false, 1048576, array['image/jpeg'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists "Word image files: own" on storage.objects;
create policy "Word image files: own"
  on storage.objects for all to authenticated
  using (bucket_id = 'word-images' and split_part(name, '/', 1) = auth.uid()::text)
  with check (bucket_id = 'word-images' and split_part(name, '/', 1) = auth.uid()::text);

-- ===== Nhắc bài sắp đến hạn =====
-- Mỗi bài nhắc một học sinh một lần. Đổi hạn thì nhắc lại theo hạn mới.
-- work_id: bài tập hoặc bài luyện nói
create table if not exists public.due_reminders (
  work_id uuid not null,
  student_id uuid not null references public.profiles(id) on delete cascade,
  due_at timestamptz not null,
  claimed_at timestamptz not null default now(),
  sent_at timestamptz,
  primary key (work_id, student_id, due_at)
);
create index if not exists due_reminders_student_id_idx on public.due_reminders (student_id);

alter table public.due_reminders enable row level security;
revoke all on public.due_reminders from anon, authenticated;

-- Trả về những bài cần gửi email nhắc. Web chạy mỗi sáng, 36 giờ là đủ cho bài hết hạn
-- tối nay và ngày mai. Email gửi lỗi thì lần chạy sau (cách ít nhất 1 giờ) gửi lại.
create or replace function public.collect_due_reminders()
returns table (
  kind text, work_id uuid, student_id uuid, title text, stage text, due_at timestamptz,
  class_id uuid, class_name text, email text, full_name text
)
language sql
security definer set search_path = ''
as $$
  with work as (
    select 'homework' as kind, a.id, a.class_id, a.title, a.stage, a.due_at, m.student_id
    from public.assignments a
    join public.class_members m on m.class_id = a.class_id
    where a.stage in ('pre', 'post')
      and not exists (
        select 1 from public.submissions s
        where s.assignment_id = a.id and s.student_id = m.student_id
      )
    union all
    select 'lesson', l.id, l.class_id, l.title, null, l.due_at, m.student_id
    from public.lessons l
    join public.class_members m on m.class_id = l.class_id
    where (
      select count(*) from public.recordings r
      where r.lesson_id = l.id and r.student_id = m.student_id
        and r.sentence < jsonb_array_length(l.sentences)
    ) < jsonb_array_length(l.sentences)
    union all
    select 'vocab', v.id, v.class_id, v.title, null, v.due_at, m.student_id
    from public.vocab_sets v
    join public.class_members m on m.class_id = v.class_id
    where v.due_at is not null and exists (
      select 1 from jsonb_array_elements(v.words) w
      where not exists (
        select 1 from public.word_cards k
        where k.student_id = m.student_id and k.word = lower(trim(w->>'word'))
          and k.reviewed_at is not null
      )
    )
  ), due as (
    select w.*, c.name as class_name
    from work w
    join public.classes c on c.id = w.class_id
    where c.grade is null -- lớp THCS chỉ học theo Unit
      and c.deleted_at is null
      and w.due_at > now()
      and w.due_at <= now() + interval '36 hours'
  ), claimed as (
    insert into public.due_reminders as d (work_id, student_id, due_at)
    select due.id, due.student_id, due.due_at from due
    on conflict on constraint due_reminders_pkey do update
      set claimed_at = now()
      where d.sent_at is null and d.claimed_at < now() - interval '1 hour'
    returning d.work_id, d.student_id
  )
  select due.kind, due.id, due.student_id, due.title, due.stage, due.due_at,
    due.class_id, due.class_name, p.email, p.full_name
  from due
  join claimed on claimed.work_id = due.id and claimed.student_id = due.student_id
  join public.profiles p on p.id = due.student_id
  order by due.class_id, due.student_id, due.due_at, due.id;
$$;

create or replace function public.mark_due_reminders_sent(p_student_id uuid, p_work_ids uuid[])
returns void
language sql
security definer set search_path = ''
as $$
  update public.due_reminders
  set sent_at = now()
  where student_id = p_student_id and work_id = any (p_work_ids) and sent_at is null;
$$;

-- Chỉ máy chủ của web gọi được (bằng khóa bí mật), người dùng thì không
revoke execute on function
  public.collect_due_reminders(), public.mark_due_reminders_sent(uuid, uuid[])
from public, anon, authenticated;
grant execute on function
  public.collect_due_reminders(), public.mark_due_reminders_sent(uuid, uuid[])
to service_role;

-- ===== Kho file đã dùng bao nhiêu byte, chỉ giáo viên xem được =====
create or replace function public.storage_used()
returns bigint
language sql stable
security definer set search_path = ''
as $$
  select sum((o.metadata->>'size')::bigint)::bigint
  from storage.objects o
  where exists (
    select 1 from public.profiles where id = auth.uid() and role = 'teacher'
  );
$$;
revoke execute on function public.storage_used() from public, anon;
grant execute on function public.storage_used() to authenticated;

-- ===== Ai đã học bộ từ của lớp =====
-- p_due_at = null là bỏ hạn
create or replace function public.set_vocab_due(p_id uuid, p_due_at timestamptz)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  update public.vocab_sets set due_at = p_due_at
  where id = p_id and public.is_class_staff(class_id);
  if not found then
    raise exception 'NOT_CLASS_STAFF';
  end if;
end;
$$;

-- Giáo viên thấy cả lớp, học sinh chỉ thấy của mình
create or replace function public.vocab_progress(p_class_id uuid)
returns table (set_id uuid, student_id uuid, total integer, studied integer, known integer)
language sql stable
security definer set search_path = ''
as $$
  select v.id, m.student_id, count(*)::integer, count(c.word)::integer,
    (count(*) filter (where c.box > 0))::integer
  from public.vocab_sets v
  join public.class_members m on m.class_id = v.class_id
  cross join lateral (
    select distinct lower(trim(item->>'word')) as word
    from jsonb_array_elements(v.words) item
  ) w
  left join public.word_cards c
    on c.student_id = m.student_id and c.word = w.word and c.reviewed_at is not null
  where v.class_id = p_class_id
    and (m.student_id = auth.uid() or public.is_class_staff(p_class_id))
  group by v.id, m.student_id;
$$;

-- Các từ nhiều em trong lớp từng trả lời sai nhất
create or replace function public.vocab_hard_words(p_set_id uuid)
returns table (word text, missed integer, names text)
language sql stable
security definer set search_path = ''
as $$
  select w.word, count(*)::integer,
    string_agg(coalesce(p.full_name, p.email), ', ' order by p.full_name)
  from public.vocab_sets v
  cross join lateral (
    select distinct lower(trim(item->>'word')) as word
    from jsonb_array_elements(v.words) item
  ) w
  join public.class_members m on m.class_id = v.class_id
  join public.word_cards c on c.student_id = m.student_id and c.word = w.word and c.misses > 0
  join public.profiles p on p.id = m.student_id
  where v.id = p_set_id and public.is_class_staff(v.class_id)
  group by w.word
  order by 2 desc, 1
  limit 20;
$$;

revoke execute on function
  public.set_vocab_due(uuid, timestamptz), public.vocab_progress(uuid),
  public.vocab_hard_words(uuid)
from public, anon;
grant execute on function
  public.set_vocab_due(uuid, timestamptz), public.vocab_progress(uuid),
  public.vocab_hard_words(uuid)
to authenticated;

-- ===== Chữa bài viết ngay trên bài =====
-- Các bản cũ của bài viết, kèm lỗi giáo viên đã chữa
create table if not exists public.essay_versions (
  submission_id uuid not null references public.submissions(id) on delete cascade,
  number integer not null,
  content text not null,
  marks jsonb not null,
  score numeric(3, 1),
  feedback text not null,
  created_at timestamptz not null default now(),
  primary key (submission_id, number)
);
alter table public.essay_versions enable row level security;
revoke all on public.essay_versions from anon, authenticated;
grant select on public.essay_versions to authenticated;
drop policy if exists "Essay versions: staff and self" on public.essay_versions;
create policy "Essay versions: staff and self"
  on public.essay_versions for select to authenticated
  using (exists (select 1 from public.submissions s where s.id = submission_id));

-- Bài đã chữa mà em đổi nội dung thì cất bản cũ, bản mới chờ chấm lại từ đầu
create or replace function private.keep_essay_version()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  if new.content is distinct from old.content
    and (old.essay_marks <> '[]' or old.returned_at is not null) then
    insert into public.essay_versions (submission_id, number, content, marks, score, feedback)
    select old.id, count(*) + 1, old.content, old.essay_marks, old.score, old.feedback
    from public.essay_versions where submission_id = old.id;
    new.essay_marks := '[]';
    new.returned_at := null;
    new.score := null;
    new.feedback := '';
    new.graded_at := null;
  end if;
  return new;
end;
$$;
create or replace trigger keep_essay_version before update of content on public.submissions
  for each row execute function private.keep_essay_version();

-- p_content: bản giáo viên đang xem, em vừa nộp bản khác thì không lưu nhầm chỗ.
-- p_note = null là giữ nhận xét cũ. p_return: trả bài cho em sửa lại.
create or replace function public.mark_essay(
  p_submission_id uuid, p_content text, p_marks jsonb, p_note text, p_return boolean
)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  target public.submissions;
begin
  select * into target from public.submissions where id = p_submission_id for update;
  if target.id is null or not public.is_assignment_staff(target.assignment_id) then
    raise exception 'NOT_CLASS_STAFF';
  end if;
  if target.content = '' or target.content is distinct from p_content then
    raise exception 'CONTENT_CHANGED';
  end if;
  if jsonb_typeof(p_marks) is distinct from 'array' then
    raise exception 'INVALID_MARKS';
  end if;
  if jsonb_array_length(p_marks) > 300 or exists (
    select 1 from jsonb_array_elements(p_marks) m
    where coalesce(m->>'start', '') !~ '^\d{1,5}$'
      or coalesce(m->>'end', '') !~ '^\d{1,5}$'
      or char_length(coalesce(m->>'kind', '')) not between 1 and 20
      or char_length(coalesce(m->>'note', '')) > 500
  ) then
    raise exception 'INVALID_MARKS';
  end if;

  update public.submissions
  set essay_marks = p_marks, feedback = coalesce(trim(p_note), feedback),
      returned_at = case when p_return then now() else returned_at end
  where id = p_submission_id;
  if p_return then
    insert into public.notifications (user_id, class_id, kind, message, path)
    select target.student_id, a.class_id, 'redo',
      'Giáo viên đã chữa bài, em sửa lại nhé: ' || a.title, '/student/homework/' || a.id
    from public.assignments a where a.id = target.assignment_id;
  end if;
end;
$$;

-- Em nộp bản sửa của bài đã được trả. Giữ nguyên ngày nộp lần đầu nên không bị tính nộp muộn.
create or replace function public.revise_essay(p_assignment_id uuid, p_content text)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  target public.submissions;
begin
  select s.* into target
  from public.submissions s join public.assignments a on a.id = s.assignment_id
  where s.assignment_id = p_assignment_id and s.student_id = auth.uid()
    and public.is_class_member(a.class_id)
  for update of s;
  if target.returned_at is null then
    raise exception 'NOT_RETURNED';
  end if;
  if trim(coalesce(p_content, '')) in ('', target.content) then
    raise exception 'NOT_REVISED';
  end if;
  update public.submissions set content = trim(p_content), revised_at = now()
  where id = target.id;
end;
$$;

revoke execute on function
  public.mark_essay(uuid, text, jsonb, text, boolean), public.revise_essay(uuid, text)
from public, anon;
grant execute on function
  public.mark_essay(uuid, text, jsonb, text, boolean), public.revise_essay(uuid, text)
to authenticated;

-- ===== Nhắc giáo viên tải bản sao lưu =====
alter table public.profiles add column if not exists backed_up_at timestamptz;
create or replace function public.mark_backed_up()
returns void
language sql
security definer set search_path = ''
as $$
  update public.profiles set backed_up_at = now() where id = auth.uid() and role = 'teacher';
$$;
revoke execute on function public.mark_backed_up() from public, anon;
grant execute on function public.mark_backed_up() to authenticated;

-- ===== Tự sao lưu mỗi tuần =====
-- Mọi dữ liệu của một giáo viên, trừ lớp đã xóa. File bài nộp, ảnh, video chỉ có tên.
create or replace function private.backup_data(p_teacher uuid)
returns jsonb
language sql stable
security definer set search_path = ''
as $$
  with c as materialized (
    select id, name, code, grade, created_at from public.classes
    where teacher_id = p_teacher and deleted_at is null
  )
  select jsonb_build_object(
    'classes', (select jsonb_agg(to_jsonb(c) order by c.created_at, c.id) from c),
    'members', (
      select jsonb_agg(to_jsonb(x) || jsonb_build_object('full_name', p.full_name, 'email', p.email)
        order by x.class_id, x.student_id)
      from public.class_members x join c on c.id = x.class_id
      join public.profiles p on p.id = x.student_id
    ),
    'parents', (
      select jsonb_agg(to_jsonb(x) order by x.class_id, x.id)
      from public.parent_contacts x join c on c.id = x.class_id
    ),
    'attendance', (
      select jsonb_agg(to_jsonb(x) || jsonb_build_object('class_id', s.class_id, 'held_on', s.held_on)
        order by s.class_id, s.held_on, x.student_id)
      from public.attendance x join public.class_sessions s on s.id = x.session_id
      join c on c.id = s.class_id
    ),
    'fees', (
      select jsonb_agg(to_jsonb(x) order by x.class_id, x.from_month)
      from public.class_fees x join c on c.id = x.class_id
    ),
    'payments', (
      select jsonb_agg(to_jsonb(x) order by x.class_id, x.month, x.student_id)
      from public.tuition_payments x join c on c.id = x.class_id
    ),
    'notices', (
      select jsonb_agg(to_jsonb(x) order by x.class_id, x.student_id, x.period)
      from public.tuition_notices x join c on c.id = x.class_id
    ),
    'assignments', (
      select jsonb_agg(to_jsonb(x) || jsonb_build_object('key', k.answers) order by x.due_at, x.id)
      from public.assignments x join c on c.id = x.class_id
      left join public.assignment_keys k on k.assignment_id = x.id
    ),
    'submissions', (
      select jsonb_agg(to_jsonb(x) order by x.submitted_at, x.id)
      from public.submissions x join public.assignments a on a.id = x.assignment_id
      join c on c.id = a.class_id
    ),
    'versions', (
      select jsonb_agg(to_jsonb(x) order by x.submission_id, x.number)
      from public.essay_versions x join public.submissions s on s.id = x.submission_id
      join public.assignments a on a.id = s.assignment_id join c on c.id = a.class_id
    ),
    'lessons', (
      select jsonb_agg(to_jsonb(x) order by x.due_at, x.id)
      from public.lessons x join c on c.id = x.class_id
    ),
    'comments', (
      select jsonb_agg(to_jsonb(x) order by x.lesson_id, x.student_id, x.sentence)
      from public.speaking_comments x join public.lessons l on l.id = x.lesson_id
      join c on c.id = l.class_id
    ),
    'tests', (
      select jsonb_agg(to_jsonb(x) || jsonb_build_object(
          'class_id', t.class_id, 'title', t.title, 'held_on', t.held_on
        ) order by t.held_on, t.id, x.student_id)
      from public.mini_test_scores x join public.mini_tests t on t.id = x.test_id
      join c on c.id = t.class_id
    ),
    'reports', (
      select jsonb_agg(to_jsonb(x) order by x.class_id, x.student_id, x.period)
      from public.report_comments x join c on c.id = x.class_id
    ),
    'sets', (
      select jsonb_agg(to_jsonb(x) order by x.created_at, x.id)
      from public.vocab_sets x join c on c.id = x.class_id
    ),
    'exercises', (
      select jsonb_agg(to_jsonb(x) || jsonb_build_object('topic', t.name, 'key', k.answers)
        order by x.created_at, x.id)
      from public.unit_exercises x
      left join public.unit_topics t on t.id = x.topic_id
      left join public.unit_exercise_keys k on k.exercise_id = x.id
      where x.teacher_id = p_teacher
    ),
    'unit_results', (
      select jsonb_agg(to_jsonb(x) order by x.exercise_id, x.student_id)
      from public.unit_results x join public.unit_exercises e on e.id = x.exercise_id
      where e.teacher_id = p_teacher
        and exists (
          select 1 from public.class_members m join c on c.id = m.class_id
          where m.student_id = x.student_id
        )
    ),
    'announcements', (
      select jsonb_agg(to_jsonb(x) order by x.created_at, x.id)
      from public.announcements x join c on c.id = x.class_id
    ),
    'documents', (
      select jsonb_agg(to_jsonb(x) order by x.created_at, x.id)
      from public.class_documents x join c on c.id = x.class_id
    )
  );
$$;
revoke execute on function private.backup_data(uuid) from public;

-- Giáo viên tự tải về
create or replace function public.my_backup()
returns jsonb
language sql stable
security definer set search_path = ''
as $$
  select private.backup_data(auth.uid());
$$;
revoke execute on function public.my_backup() from public, anon;
grant execute on function public.my_backup() to authenticated;

-- Web gửi vào email. 6 ngày rưỡi vì mỗi sáng web chạy lệch giờ một chút.
create or replace function public.teachers_to_back_up()
returns table (id uuid, email text)
language sql stable
security definer set search_path = ''
as $$
  select p.id, p.email from public.profiles p
  where p.role = 'teacher'
    and (p.backed_up_at is null or p.backed_up_at < now() - interval '6 days 12 hours')
    and exists (
      select 1 from public.classes c where c.teacher_id = p.id and c.deleted_at is null
    );
$$;

create or replace function public.collect_backup(p_teacher uuid)
returns jsonb
language sql stable
security definer set search_path = ''
as $$
  select private.backup_data(p_teacher);
$$;

create or replace function public.mark_backup_sent(p_teacher uuid)
returns void
language sql
security definer set search_path = ''
as $$
  update public.profiles set backed_up_at = now() where id = p_teacher;
$$;

-- Chỉ máy chủ của web gọi được (bằng khóa bí mật), người dùng thì không
revoke execute on function
  public.teachers_to_back_up(), public.collect_backup(uuid), public.mark_backup_sent(uuid)
from public, anon, authenticated;
grant execute on function
  public.teachers_to_back_up(), public.collect_backup(uuid), public.mark_backup_sent(uuid)
to service_role;
