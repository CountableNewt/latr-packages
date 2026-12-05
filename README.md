# latr-packages

Public npm/Bun packages for L@tr.link: lexicons, deterministic record keys, gateway client headers, and OpenAPI/Bruno contracts.

## Packages

| Package | Description |
|---------|-------------|
| `@stygian/latr-record-keys` | SHA-256 base32 rkeys and fingerprints (golden-vector tested) |
| `@stygian/latr-gateway-client` | Gateway auth headers, route→XRPC mapping, upstream DPoP proof helpers |
| `@stygian/latr-lexicons` | `link.latr.bookmarks.*` schemas and historical `link.latr.saved.*` contracts |

## Development

```bash
scripts/bootstrap.sh
scripts/check.sh
```

## License

MIT

### Personal spaces

L@tr personal data uses a `link.latr.personal` space with key `self` and the
`com.atproto.personalspace.policy` access policy. The space holds ordinary
`community.lexicon.bookmarks.bookmark` records, `link.latr.bookmarks.metadata`,
and a `link.latr.actor.preferences` record with key `self`. Reusing the community
bookmark lexicon preserves its schema and namespace; access is determined by the
space rather than by the namespace owner.

First-party OAuth clients must request `LATR_PERSONAL_SPACE_OAUTH_SCOPE` and
reauthorize existing accounts. Normal reads and writes target
`com.atproto.space.*`. Probe the PDS before OAuth with `probePdsSpacesSupport`;
only an explicit unknown-method response enables public repository fallback.
Authorization errors, outages, and generic HTTP errors do not enable fallback.
An unsupported PDS should request `LATR_PUBLIC_FALLBACK_OAUTH_SCOPES`, because
older authorization servers may reject `space:` scopes. Client metadata permits
both paths. Preferences stay local in unsupported-PDS fallback mode.
Space record URIs use
`at:space/{authority}/link.latr.personal/self/{author}/{collection}/{rkey}`.

`link.latr.spaces.migratePublic` copies a bounded page of public bookmarks and
metadata into the space, then deletes public originals only after verifying
destination contents. Source deletion uses a public repository commit snapshot (`swapCommit`) so
concurrent public edits remain untouched and are reported as conflicts. Historical public copies
elsewhere cannot be retracted.
Both migration methods carry their larger upstream DPoP proof pools in the JSON
request body. Spaces currently lack the public repository's `swapRecord`
compare-and-swap field, so clients must not claim equivalent concurrency
protection. Space access controls are not end-to-end encryption.
