# Public Suffix List request for `provaspace.me` (PE-2 C3, ADR-065) — draft for the owner

**Why:** every live-preview session runs at its own `<label>.provaspace.me`. Browsers isolate the
origins already (the sandbox, the CSP and the label do the security work), but a cookie a seller's
page sets with `Domain=provaspace.me` is sent to every other session until `provaspace.me` is a
public suffix. The gateway never reads cookies, so nothing of Prova is exposed; this closes the last
cross-session channel listed in ADR-065's honest limits.

**Before you open it (checked 04/12/2026 against the PSL guidelines and recent PRs):**

- Only the domain owner (or an authorised representative) may submit. Third parties are refused.
- The registration of `provaspace.me` must run **more than 2 years** past the PR date: renew first if
  needed and say so in the PR.
- A TXT record `_psl.provaspace.me` with the PR's URL must be live before you tick the box, and stay.
- Reviewers have recently declined private entries for services with **fewer than about 3,000
  distinct users** (people using the service, not visitors). Prova is below that today: expect the
  PR to wait or be declined. Nothing in PE-2 depends on it; the limit stays documented until then.
- It is not a workaround for rate limits; do not mention certificates.
- Removal takes months once browsers ship the list: only submit if `provaspace.me` will only ever
  hold preview sessions.

**Steps:**

1. Fork https://github.com/publicsuffix/list, edit `public_suffix_list.dat`, add the block below in
   the PRIVATE section, sorted by organisation name (look for the neighbours starting with "Prov").
2. Open the PR with the template filled in (text below), then add the TXT record in Cloudflare:
   DNS → Add record → type `TXT`, name `_psl`, content `https://github.com/publicsuffix/list/pull/<number>`.
3. Check it is public: `dig +short TXT _psl.provaspace.me` shows the URL. Then tick the box in the PR.
4. Put the PR link in `docs/planning/verified-marketplace/01-decision-log.md` (C3).

**Entry:**

```
// Prova : https://provaspace.app
// Submitted by <your name> <<an address you read>>
provaspace.me
```

**PR description:**

> Prova (https://provaspace.app) is a marketplace for digital assets. Sellers of static web templates
> can publish a live preview; each viewing session is served from its own subdomain
> `<random label>.provaspace.me` and runs the seller's untrusted HTML/JavaScript in a sandboxed iframe.
> Sessions belong to different sellers and viewers and must not share cookies or storage.
> `provaspace.me` is used only for these sessions; the product itself runs on `provaspace.app`.
>
> - Organization website: https://provaspace.app
> - Reason: cookie and storage isolation between independent user-controlled subdomains
> - Number of users: <today's number of sellers and buyers>
> - DNS verification: `_psl.provaspace.me` TXT points to this PR
> - Registration expires: <date, more than 2 years away>
