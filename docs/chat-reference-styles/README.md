# Chat design reference collection

WhatsApp Web is the primary interaction reference. Use GoPortals' existing colors, typography and sizing, with Sprig as a visual reference. Tend, Parlo, Clienter and WaCRM provide CRM interaction examples. No chat implementation is included here.

For WhatsApp-specific work, start with [the agent reference](WHATSAPP_WEB_REFERENCE.md) and [the compact verified measurements and matched rules](whatsapp-message-verified.json). They distinguish live CSS declarations, computed values, visual observations and unverified states.

## Captures

| File | Scope |
| --- | --- |
| `whatsapp-unlinked.json` | Earlier WhatsApp sign-in screen and shared stylesheet capture. Separate `verifiedRuntimeStyles` and `applicationCoverage` fields contain signed-in observations. |
| `whatsapp-message-verified.json` | Live signed-in message measurements and matched bubble CSS declarations. |
| `whatsapp-discard-live.json` | Signed-in discard dialog computed styles, dimensions and ancestor layout. |
| `whatsapp-discard-rules-live.json` | Accessible matching CSSOM declarations, indexed by dialog element. |
| `whatsapp-discard-interaction-live.json` | Live focus rules, color tokens, backdrop color and entry keyframes. |
| `whatsapp-file-forward-computed-live.json` | Signed-in file forwarding dialog, including selected-state footer, search, header and visible list elements. Computed styles and dialog-relative rectangles describe the inspected state. |
| `clienter-login.json` | Clienter sign-in screen, accessible stylesheets and computed styles. The messages route redirected to sign-in. |
| `tend-inbox.json` | Tend inbox, conversation rows, toolbar, message pane and contact panel. |
| `parlo-messages.json` | Parlo conversation list, thread, composer and contact panel. |
| `sprig-email.json` | Sprig email list, reader, controls and selection styling. |
| `sprig-settings.json` | Sprig settings screen and navigation styling. |
| `wacrm-source-styles.json` | Public WaCRM global CSS and styling lines from inbox and shared UI components. |

Browser captures include accessible CSS rules and computed font, color, sizing, spacing, borders, shadows, transitions and animation properties for visible elements. They describe the captured viewport and state. Cross-origin stylesheet rules may be unavailable through the CSSOM. The signed-in WhatsApp message capture is documented separately. Clienter chat styling remains unverified by the sign-in capture.

## Sources

- [WhatsApp Web](https://web.whatsapp.com/) and [official help](https://faq.whatsapp.com/668538004658079/)
- [WaCRM source](https://github.com/ArnasDon/wacrm) and [documentation](https://fabulacrm.tech/docs/inbox)
- [Clienter messages](https://app.clienter.co.in/messages/5d23e604-c074-489e-8502-fc739037e9ce)
- [Tend inbox](https://demo.codeandchill.store/tend/#/inbox/c1)
- [Parlo messages](https://demo.codeandchill.store/parlo/messages/th-jonas)
- [Sprig emails](https://demo.codeandchill.store/sprig/#/emails)

Use `app/globals.css` for GoPortals design tokens. Reference colors are observations and do not replace the CRM palette. Keep future chat rules and implementation decisions separate from these captures.
