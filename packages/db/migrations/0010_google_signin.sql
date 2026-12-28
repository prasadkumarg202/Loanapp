-- Sign in with Google as well as mobile OTP.
-- An account has a verified mobile number, a Google account, or both. Google
-- accounts are matched only by Google's stable subject id, never by email
-- (profile emails are typed by users and unverified).

alter table profiles alter column phone drop not null;
alter table profiles add column google_sub text unique check (google_sub is null or length(google_sub) between 1 and 255);
alter table profiles add constraint profiles_has_identity check (phone is not null or google_sub is not null);

-- How each session was started, for the admin sign-in counts.
alter table auth_sessions add column method text not null default 'otp' check (method in ('otp', 'google'));
create index on auth_sessions (last_seen_at);
