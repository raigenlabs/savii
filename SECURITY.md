# Security Policy

## Supported Versions

Security fixes are applied to the latest commit on the `main` branch.

| Version | Supported |
| :--- | :--- |
| `main` | Yes |

## Reporting a Vulnerability

If you discover a security vulnerability—especially issues involving SSRF, URL validation bypasses, proxy header injection, or unsafe file handling in `/api/extract`, `/api/download`, or `lib/security.ts`—please **do not open a public issue**.

Instead, report it privately via **GitHub Security Advisories** ("Report a vulnerability" in the repository's **Security** tab).

Please include:

- A clear description of the vulnerability and potential impact.
- Steps to reproduce or a minimal proof of concept.
- Affected files or endpoints, if known.

We will acknowledge your report promptly, investigate, and coordinate a fix before public disclosure.

## Built-in Protections

- Outbound fetches in `lib/security.ts` reject non-HTTP(S) schemes, credentials-in-URL, localhost, private RFC1918 ranges, loopback, link-local, and cloud metadata addresses.
- Server responses enforce byte and timeout limits when reading HTML or proxying media.
- User archive data is stored locally in the browser (`localStorage`) rather than in a remote database.
