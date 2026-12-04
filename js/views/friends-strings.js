/* Interface text for friend streaks. Easy Chinese keeps the same keys in its
   i18n tables (en.js / ja.js), so views/friends.js is identical in both apps. */
const EN = {
  fr_title: 'Friends',
  fr_lede: 'Study on the same days as a friend to build a streak together. Your friend can be learning Japanese in Easy Nihongo or Chinese in Easy Chinese.',
  fr_not_setup: 'Friend streaks are not set up in this build of the app.',
  fr_how_title: 'How friend streaks work',
  fr_how_1: 'Pick a nickname your friends will see.',
  fr_how_2: 'Send a friend your invite code, or enter theirs.',
  fr_how_3: 'Each day you both study, your shared streak grows by one.',
  fr_privacy: 'Only your nickname, which app you use and the dates you studied are shared with your friends. Your lessons, answers and scores never leave this device.',
  fr_nickname: 'Nickname',
  fr_nickname_hint: 'Shown to your friends. Up to 24 characters.',
  fr_turn_on: 'Turn on friend streaks',
  fr_your_friends: 'Your friends',
  fr_refresh: 'Refresh',
  fr_loading: 'Loading…',
  fr_none: 'No friends yet. Invite someone below.',
  fr_learning_ja: 'Learning Japanese',
  fr_learning_zh: 'Learning Chinese',
  fr_day_short: 'day',
  fr_days_short: 'days',
  fr_streak: '{n}-day friend streak',
  fr_no_streak: 'No friend streak yet',
  fr_best: 'Best streak: {n} days',
  fr_both_done: 'You both studied today.',
  fr_wait_them: 'You studied today. Waiting on {name}.',
  fr_wait_me: '{name} studied today. Your turn.',
  fr_neither: 'Neither of you has studied yet today.',
  fr_week_label: 'Last 7 days',
  fr_both: 'both of you',
  fr_you: 'you',
  fr_remove: 'Remove',
  fr_remove_q: 'Remove {name}?',
  fr_remove_body: 'Your friend streak with {name} ends for both of you.',
  fr_invite_title: 'Invite a friend',
  fr_invite_blurb: 'Get a code and send it to a friend. They enter it under Friends in either app.',
  fr_make_code: 'Get an invite code',
  fr_new_code: 'New code',
  fr_code_label: 'Your invite code',
  fr_invite_expiry: 'Works once and expires in 48 hours.',
  fr_share: 'Share',
  fr_copy: 'Copy',
  fr_copied: 'Copied.',
  fr_share_text: 'Want to keep a study streak together? Open Friends in Easy Nihongo ({link}) or Easy Chinese ({link2}) and enter my code: {code}',
  fr_have_code: 'Have a code?',
  fr_add: 'Add friend',
  fr_added: 'You and {name} are now friends.',
  fr_already: 'You are already friends with {name}.',
  fr_settings: 'Your friend streak settings',
  fr_shown_as: 'Friends see you as',
  fr_rename: 'Change nickname',
  fr_save: 'Save',
  fr_cancel: 'Cancel',
  fr_leave: 'Turn off friend streaks',
  fr_leave_q: 'Turn off friend streaks?',
  fr_leave_body: 'This removes your nickname, friends and shared study dates from the friend service. Your progress on this device is not affected.',
  fr_offline: 'Could not reach the friend service. Check your connection and try again.',
  fr_err_code: 'That code was not found or has expired.',
  fr_err_own: 'That is your own code. Send it to a friend instead.',
  fr_err_full: 'Friend limit reached (30).',
  fr_err_signed_out: 'This device is no longer signed up for friend streaks.',
  fr_err_clock: "This device's date looks wrong. Check the date and time settings.",
  fr_err_generic: 'Something went wrong ({code}).',
  fr_home_title: 'Friend streaks',
  fr_home_all: 'All friends',
  fr_home_more: '+{n} more',
  nav_friends: 'Friends'
};

/** Page title as this app's router expects it (plain text here, an i18n key in Easy Chinese). */
export const TITLE = EN.fr_title;

export function L(key, params) {
  let s = EN[key] ?? key;
  if (params) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in params ? String(params[k]) : m));
  return s;
}

export function dayInitial(day) {
  return new Intl.DateTimeFormat(undefined, { weekday: 'narrow', timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`));
}
