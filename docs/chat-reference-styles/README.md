# Chat design reference collection

Use [whatsapp-styles.json](whatsapp-styles.json) as the single WhatsApp Web reference.

- `captures` contains computed styles, CSS rules, measurements and interaction observations, keyed by their original capture names.
- `documents` contains the original reference guides and notes, keyed by their former filenames. Links inside those archived notes refer to these keys.
- Add future WhatsApp captures and notes to this same file. Avoid creating separate files per screen or feature.

WhatsApp Web is the primary interaction reference. Captures describe specific states and may vary by theme, viewport and app version. Distinguish measured CSS from visual observations and unverified states.

Other references remain separate.

| File | Scope |
| --- | --- |
| `clienter-login.json` | Clienter sign-in screen |
| `tend-inbox.json` | Tend inbox and conversation panel |
| `parlo-messages.json` | Parlo conversation list and thread |
| `sprig-styles.json` | Sprig email interface |
| `wacrm-source-styles.json` | Public WaCRM styling |
| `gochat-group-membership-computed.json` | GoChat local computed styles |

Use `app/globals.css` for GoPortals implementation styles.
