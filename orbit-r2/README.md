# Orbit preview service

The Worker serves individual preview copies from the private orbit-previews R2 bucket. Original files stay in Google Drive. An Orbit preview URL contains a random object identifier. Anyone with that link can view or download the copy independently of Drive permissions. Links have no automatic expiry. Delete a preview to revoke future access. Downloaded copies cannot be recalled.

## Deployment

1. Sign in to your Cloudflare account and review R2 charges. Use a private bucket named orbit-previews. Leave public bucket access disabled.
2. In the orbit-r2 folder run `node test.mjs` to check the Worker with a simulated bucket.
3. With Wrangler signed in to the intended account, run `npx wrangler deploy` from this folder. The configuration binds PREVIEWS to the bucket.
4. Run `npx wrangler secret put PUBLISH_TOKEN` and enter a new long random password with at least 32 characters when prompted. Store this publishing password in your password manager. Never use a Cloudflare login password or API key in Orbit. Uploads and deletions remain disabled until the secret exists.
5. Use the deployed https://orbit-previews.YOUR-SUBDOMAIN.workers.dev origin in Orbit. The Worker permits browser requests from https://ashimdey47.github.io.

## Publishing a preview

Open a photo, an OBJ with its textures, or a north-up GeoTIFF with a supported EPSG code. If Drive blocks an original, use Files → Preview local files to open your own copy. For large OBJ files use Orbit's mobile mode to simplify the model before export.

Under Files → Cloudflare R2 previews select Prepare preview. This creates a local copy for review. Enter your Worker origin and publishing password. Choose Upload preview to R2 and then Copy preview link. The ordinary Copy client link button on a Drive project still produces a Drive link.

To revoke a preview, paste its link into Preview link, enter the Worker URL and publishing password and choose Delete preview. The original file is unchanged.

## Scope

Each link loads one snapshot. The preview excludes active overlays and does not update when Drive changes. Image previews use JPEG. Terrain and orthomosaic previews use GeoTIFF. OBJ previews use GLB. The size limit is 48 MiB. Recheck elevation units and use the original survey for final measurements. A preview can contain sensitive coordinates and visual details. Publish only copies you are authorized to share.
