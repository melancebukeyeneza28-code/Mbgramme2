---
name: Admin authentication
description: Security boundary for Mbgramme admin dashboard requests.
---

Admin API requests require the signed token returned by a successful login for the configured admin account. A client-supplied admin email header is not an authorization mechanism.

**Why:** The old email-only header could be forged by any client and would expose admin operations.

**How to apply:** Preserve the login-issued token flow when changing admin screens or endpoints. Existing sessions from before the change need a fresh login so the token is stored.