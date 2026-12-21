# Contributing to savii

Thank you for your interest in contributing to **savii**! Every bug report, UI refinement, documentation fix, and extractor improvement helps make the project better.

## Ways to Contribute

- **Report bugs** using the GitHub Bug Report template with reproduction steps and the platform type (no private URLs or personal data).
- **Suggest features** using the Feature Request template.
- **Improve extractors & fallbacks** inside `lib/extractor.ts` and `src/lib/clientFallback.ts`.
- **Refine responsive UI & accessibility** across desktop and mobile viewports.
- **Update documentation** for setup, deployment, or self-hosted backends.

## Local Development Setup

1. Fork the repository and create a new branch from `main`:

   ```bash
   git checkout -b feat/your-change
   ```

2. Install dependencies:

   ```bash
   npm install
   ```

3. Copy `.env.example` to `.env` if you want to test optional self-hosted backends (`COBALT_API_URL`, `INVIDIOUS_API_URL`, `PIPED_API_URL`).

4. Run the local dev server:

   ```bash
   npm run dev
   ```

## Before Opening a Pull Request

Run both checks and confirm they pass with zero errors:

```bash
npm run lint
npm run build
```

### Pull Request Checklist

- Keep changes focused and well-scoped.
- Match the existing TypeScript, React functional component, and Tailwind CSS v4 conventions.
- Do not introduce hardcoded secrets, private keys, or committed `.env` files.
- If adding or modifying server-side fetches, **always** route URL validation and requests through `lib/security.ts` (`assertSafePublicUrl`, `safeFetch`, `readTextWithLimit`) to preserve SSRF protection.
- Verify UI changes on both mobile (`~360px–390px`) and desktop (`1280px–1440px`) widths.
- Write clear commit messages and describe *what* changed and *why* in your PR description.

## Code of Conduct

All contributors are expected to follow our [Code of Conduct](./CODE_OF_CONDUCT.md).

## License

By contributing to savii, you agree that your contributions will be licensed under the [MIT License](./LICENSE).
