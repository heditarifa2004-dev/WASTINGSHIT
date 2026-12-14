# WASTING FROUT — CD PAGE

## Publish on GitHub Pages

1. Create a GitHub repository, for example `wasting-frout-cd-page`.
2. Upload **the contents of this folder** to the repository root. `package.json`, `index.html`, `src/`, `public/`, and `.github/` must be at the top level.
3. In the repository, open **Settings → Pages**.
4. Under **Build and deployment**, choose **GitHub Actions** as the source.
5. Commit/push the files to the `main` branch. GitHub Actions will build and publish the site automatically.
6. When the workflow finishes, GitHub will show the public URL in **Settings → Pages**.

## Run locally

Requires Node.js 22.

```bash
npm ci
npm run dev
```

## Build locally

```bash
npm run build
npm run preview
```

The 3D model and media files are served from `public/assets/`.
