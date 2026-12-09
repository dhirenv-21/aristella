# Security policy

Aristella is an educational and research simulator. Its quantum channel is simulated, and it is not meant
to protect real secrets.

That said, the web application itself (session tokens, role enforcement, the API and the WebSocket hub)
should behave correctly, and reports about it are welcome.

## Reporting a vulnerability

Please **do not open a public issue**. Use GitHub's
[private vulnerability reporting](https://github.com/dhirenv-21/aristella/security/advisories/new)
instead, with steps to reproduce and the impact you expect.

You should get a reply within a week.

## Deployment notes

- Set `QS_SECRET_KEY` to a strong random value in any exposed deployment. The backend refuses to start in
  production without it.
- Restrict `QS_CORS_ORIGINS` to the frontend origins you actually use.
