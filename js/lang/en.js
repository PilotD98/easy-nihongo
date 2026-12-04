/* English strings this app supplies to the shared engine (core/). Core has its
   own table (core/strings/en.js) for the screens it owns; the keys here
   override it where Easy Nihongo words something its own way. The app's own
   views still carry their text inline. */
export default {
  app_name: 'Easy Nihongo',
  search_placeholder: 'Kana, kanji, word, or grammar…',
  no_content_yet: 'No curriculum content is included in this build yet. Lookup will search everything once lessons are added.',
  no_page_at: 'There is no page at “{hash}”.',
  sr_language: 'This browser has no Japanese recognition model.'
};
