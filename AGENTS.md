<!-- orch:handoff:start -->

## Shared project handoff

Generated from reviewed orch memory. Text outside these markers is never changed.

### Approved decisions

- Wallet pass issuance lives in Daedalus-Hacker-Portal. Designs: hacker=cloud, judge=shell, sponsor=northern. Barcode is the existing profile QR. Admin shares the database and must later assign the sponsor role. _(evidence: WalletKit README maps cloud/shell/northern to Hacker/Judge/Sponsor. Portal /qr-code already shows the check-in QR. Portal UserRole had no sponsor value.)_
- WALLETWALLET_API_KEY belongs on the hacker portal server because attendees issue passes from /qr-code. Admin needs the same key only if admin later revokes or updates passes. WalletWallet MCP is for operator inspection, not runtime issuance. _(evidence: Portal owns the signed-in QR pass page and check-in scanner. WalletKit says never expose the key in client code and restrict share links to the signed-in owner.)_
- Portal and website pass art uses WalletKit normal/background.webp or normal/background.png. WalletWallet iOS uses calibrated background.png. Google/Android Wallet uses full-width strip.png. strip-classic.png is the original half-artwork fallback. _(evidence: HackCanada-Wallet-FullWidth README and assets.json: website/Android cards use normal artwork; Apple keeps background.png; Google uses strip.png.)_
- The hacker portal event schedule is public now. /schedule is visible in every phase, including to visitors who are not signed in. Challenges, shops, and other Beaver Games pages stay gated to during-event. _(evidence: User asked for schedules to be live now even without login. Production /schedule previously redirected home during pre-event. Local /schedule now returns Event Schedule without a session.)_

<!-- orch:handoff:end -->
