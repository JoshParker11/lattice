# Lattice

A web app hosted on GitHub Pages.

**Live site:** https://joshparker11.github.io/lattice/

## Deployment

Every push to `main` deploys automatically via the GitHub Actions workflow in
[`.github/workflows/pages.yml`](.github/workflows/pages.yml). It currently
publishes the repository root as a static site.

If the project later adds a build step (e.g. Vite), update the workflow to run
the build and change the `path` passed to `upload-pages-artifact` to the build
output folder (e.g. `dist`). Remember that the site is served under `/lattice/`,
so set the bundler's base path accordingly.

## Local preview

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.
