---
name: Password-reset email delivery
description: Mbgramme's current sender choice for password recovery while it has no owned domain.
---

For now, send Mbgramme password-reset emails through the user's connected Gmail account. Use the authenticated Gmail address as the sender and deliver each reset link to the address registered on that user's account. The user wants a free option while no owned sender domain is available.

**Why:** The user chose connected Gmail after confirming they do not have a domain and want a free option. Gmail did not reliably open the app's custom `jjh://` URL from the reset email.

**How to apply:** Keep reset email on connected Gmail for low-volume use. Email links must use HTTPS rather than the app's custom scheme. Use `MBGRAMME_APP_URL` for a stable published app address; use the Expo dev domain only for preview/testing. Do not require Resend or a custom domain unless the user changes this decision.
