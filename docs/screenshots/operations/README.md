# Operations dashboard screenshots

Refreshed after the native provider collectors were implemented at commit `673c6b9`. Captured from PR #101 locally at CSS viewport sizes 1440 × 1100 (desktop) and 390 × 1000 (mobile). Browser screenshots retain their original output sizes.

The application uses two isolated local PostgreSQL databases: one for portal aggregates and one for operational controls. These are empty rehearsal databases. Database size, sessions and zero record counts are actual local query results, not production or Neon account metrics. There is no active judging event or delivery queue table. External AWS, Vercel, AppSync and billing telemetry is unconfigured, as shown. No provider credentials or attendee records were used.

- `desktop-overview.png`: current mode, alerts and usage/availability.
- `provider-integrations.png`: current native collector setup/status panels; external credentials remain unconfigured.
- `service-controls.png`: administrator modes, independent pause controls and threshold editor.
- `mobile-overview.png`: responsive overview at 390 CSS pixels wide.
