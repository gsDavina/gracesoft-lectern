// Example multi-deck project. Shared settings cascade into every deck; decks can override.
export default {
  title: 'Lectern examples',
  meta: { theme: 'gracesoft', author: 'GraceSoft' },
  features: { counter: { format: 'h.v/total' } },
  decks: {
    // Passphrase comes from LECTERN_PASSPHRASE_SECRET / LECTERN_PASSPHRASE or a prompt — never from this file.
    secret: { encrypt: true },
  },
};
