# Dependency and Spatial Security Audit — 2026-12-12

## Scope and evidence

- Branch: `Walter`; comparison point before this security/spatial continuation: `5731c68`.
- The initial `npm audit` snapshot contains 20 vulnerable package records: 1 low, 6 moderate, 11 high, 2 critical. The advisories were present at the comparison point; none was introduced by the spatial contract changes.
- Latest post-update `npm audit` and `npm audit --omit=dev` both report 3 high, 0 critical, 0 moderate, 0 low. The three records are `prisma`, `@prisma/config`, and `effect`.
- No `npm audit fix --force`, broad overrides, or Prisma major downgrade was used.
- Installation results: Next 16.5.1, ws 8.23.2, PostCSS 8.5.35, Prisma/client/adapter 7.10.1, concurrently 9.2.5, Vite 8.4.2, `@aws-sdk/xml-builder` 3.972.45, baseline-browser-mapping 2.11.44. These were targeted semver-compatible updates except the existing Prisma patch update.

## Initial 20-package findings and dispositions

| Package (initial severity) | Advisory identifiers or issue | Dependency route / exposure | Current disposition |
|---|---|---|---|
| `@aws-sdk/xml-builder` (low) | Transitive `fast-xml-parser` advisory | Production: root S3 client → AWS core/XML response handling. An S3 endpoint response is remote input. | 3.972.29 → 3.972.45; no longer flagged. `fast-xml-parser` no longer resolves in the current lock. |
| `@hono/node-server` (moderate) | GHSA-92pp-h63x-v22m; GHSA-frvp-7c67-39w9; GHSA-rmxm-3fg6-px4f; GHSA-jpvv-r467-5p4w | Prisma CLI/dev subtree; static-serving path, not an app route. | Removed from current lock after Prisma 7.10.1 update; no longer flagged. |
| `@prisma/config` (high) | Prisma umbrella finding; its current relevant child is `effect` GHSA-7589-6fvf-x4pw | Optional Prisma peer from `@prisma/client` → Prisma CLI/config. No HTTP handler passes user content into Prisma schema-template compilation. | Still flagged at 7.10.1; unresolved with current Prisma 7. Release audit offers Prisma 6.12.0 only (major downgrade), declined. |
| `@prisma/dev` (moderate) | Inherited `@hono/node-server` and `valibot` advisories | Prisma CLI development subtree. | 0.24.17; no longer flagged. |
| `baseline-browser-mapping` (moderate) | GHSA-w5vr-8v7q-w6rv | Next/build metadata; invalid-input termination, not a request handler. | 2.10.27 → 2.11.44; no longer flagged. |
| `cross-spawn` (critical) | GHSA-ghv9-86vm-4v8m; GHSA-m6qr-m48x-3xhh; GHSA-w3gc-668g-rf8f | Development process-launch route; Windows batch/argument handling. Not called from an app request. | 7.0.6 → 7.1.2 with concurrently update; no longer flagged. |
| `deepmerge-ts` (high) | GHSA-ggr8-5vv4-36mx | Prisma CLI/config merge path; recursive objects are project configuration, not user composition JSON. | 8.0.2; no longer flagged. |
| `effect` (high) | GHSA-7589-6fvf-x4pw — ReDoS in `Schema.TemplateLiteral` compiled regex, affected `<=3.22.0` | Prisma config dependency. No app route invokes this parser with untrusted composition input. | 3.20.0 remains; Prisma 7.10.1 pins it. Open high finding. Do not treat as cleared. |
| `fast-uri` (high) | GHSA-v2hh-gcrm-f6hx; GHSA-7p8r-x3mc-p8w7; GHSA-f65p-4m7j-42xc; GHSA-fph4-wmhf-6fwf; GHSA-jqff-g426-hqxp; GHSA-4c8g-83qw-93j6; GHSA-qw65-cvwx-89v3; GHSA-hrr3-gc8f-f4qj; GHSA-w74x-v6f9-j3xg; GHSA-xhq7-xmqj-769h; GHSA-333x-w4r6-6crp | Initially via AJV under Prisma dev/streams tooling; not reachable from a game/API route. | 3.1.9; no longer flagged. |
| `fast-xml-parser` (moderate) | GHSA-474x-hrwr-fgx4; GHSA-7cfw-w2rf-f3jc | Initially AWS SDK XML response parsing; remote responses were the relevant input surface. | Removed from current lock when AWS XML builder updated; no longer flagged. |
| `hono` (moderate) | GHSA-xgm2-5f3f-mvvc; GHSA-hvrm-45r6-mjfj; GHSA-w62v-xxxg-mg59; GHSA-8j4g-w8fx-2239; GHSA-f23p-vx2j-j53r; GHSA-79qm-7rj5-m7r9; GHSA-54fx-42gc-7vw4; GHSA-gqvv-2mrq-wpjv; GHSA-g6gw-c38x-mqfc; GHSA-crvj-82cr-hjcx; GHSA-hxh3-vqpv-xpqv; GHSA-5r4p-p66f-jhc7; GHSA-4m76-xfj5-7975; GHSA-h7mg-cq63-vhpq; GHSA-46wx-v44x-9hh2; GHSA-4h7h-rv7c-7m2v; GHSA-3gg2-335m-rxc6 | Prisma dev-server/tool subtree; no Hono server is started by the application. | Removed from current lock after Prisma update; no longer flagged. |
| `mysql2` (high) | GHSA-3f6p-5ww8-9rcr; GHSA-rgwj-5xj2-c3m3 | Prisma CLI connector subtree. Application uses PostgreSQL adapter; no MySQL connection path. | 3.24.4; no longer flagged. |
| `nanoid` (high) | GHSA-28wg-ghj8-5hjv; GHSA-2v37-7h3g-55p8; GHSA-xwg4-73v4-xw9w | Initially Prisma/dev tooling; no user-controlled ID generation path was identified. | 3.3.20; no longer flagged. |
| `next` (critical) | GHSA-8h8q-6873-q5fj; GHSA-3g8h-86w9-wvmq; GHSA-ffhc-5mcf-pf4q; GHSA-vfv6-92ff-j949; GHSA-gx5p-jg67-6x7h; GHSA-mg66-mrh9-m8jx; GHSA-h64f-5h5j-jqjh; GHSA-c4j6-fc7j-m34r; GHSA-492v-c6pp-mqqv; GHSA-wfc6-r584-vfw7; GHSA-267c-6grr-h53f; GHSA-36qx-fr4f-26g5; GHSA-6gpp-xcg3-4w24; GHSA-m99w-x7hq-7vfj; GHSA-89xv-2m56-2m9x; GHSA-68g3-v927-f742; GHSA-4633-3j49-mh5q; GHSA-4c39-4ccg-62r3; GHSA-p9j2-gv94-2wf4; GHSA-q8wf-6r8g-63ch; GHSA-955p-x3mx-jcvp; GHSA-p293-qw3h-jr36; GHSA-2xp9-vwfh-vxw4; GHSA-vcvr-r3jv-pc5j; GHSA-4jqv-mc3x-m676; GHSA-39w2-rjm5-chcv; GHSA-f87g-xv8r-7p7x; GHSA-mcj8-r9mp-w47p; GHSA-cjq9-62q9-8jv4; GHSA-2464-fhr4-w9xw; GHSA-p3m5-59mp-jv5r; GHSA-673q-mjm6-r5xr; GHSA-26hh-7cqf-hhc6; GHSA-vc7v-qv4w-wrv8; GHSA-7qx7-33qx-rqx2; GHSA-f3mh-rxg3-f5g2; GHSA-pc58-hwjq-p385; GHSA-rhh4-g77r-r9qj | Direct dependency but this SPA/server does not import Next. Installed in production dependency set, so fixed even though the affected App Router/Image/Server Action surfaces are not used. | 16.2.4 → 16.5.1; no longer flagged. |
| `postcss` (high) | GHSA-qx2v-qp2m-jg93; GHSA-6g55-p6wh-862q; GHSA-fxqj-rqcc-2cmp; GHSA-r28c-9q8g-f849 | Direct dependency and Vite build tool. No untrusted CSS is passed through a PostCSS source-map write in the app request path. | 8.5.6 → 8.5.35; no longer flagged. Next nested PostCSS 8.5.23 is also outside these ranges. |
| `prisma` (high) | Inherited `@prisma/config` and `effect` findings | `@prisma/client` optional peer installs CLI package in dependency graph; server runtime uses generated client, not Prisma CLI commands. Config compilation is local trusted config. | 7.8.0 → 7.10.1; still flagged through the pinned `effect` child. Open high finding. |
| `sharp` (high) | GHSA-f88m-g3jw-g9cj; GHSA-rgj7-g3m4-5g8c; GHSA-wq5f-xc86-pv6w | Optional Next image processing dependency; no Next image route is used, but package is installed. | 0.34.5 → 0.35.6; no longer flagged. |
| `source-map-js` (high) | GHSA-68fv-2mgg-jv7q | PostCSS/Vite source-map tooling. | 1.3.0; no longer flagged. |
| `valibot` (moderate) | GHSA-5qjj-4xww-7phc | Prisma dev/config subtree. | 1.4.2; no longer flagged. |
| `ws` (high) | GHSA-58qx-3vcg-4xpx; GHSA-96hv-2xvq-fx4p; GHSA-37g9-w4hg-h9qr | Direct production WebSocket server package; network-reachable chunk/pong paths made this an actionable production finding. | 8.18.3 → 8.23.2; no longer flagged. |

## Additional audit records after the first report

The current audit surfaced the following before targeted dev-tool updates:

- `concurrently` 9.2.1 / `shell-quote` 1.8.4, critical: GHSA-w7jw-789q-3m8p and GHSA-395f-4hp3-45gv. Dev command runner only; updated concurrently to 9.2.5, and the records cleared.
- Vite 8.0.10, high: GHSA-v6wh-96g9-6wx3, GHSA-698v-4r3x-3vcv, GHSA-r825-w8mm-5pxw, GHSA-587h-7wmj-h5pm, GHSA-9jrq-w75r-8gcw, GHSA-rq7h-c2jc-7f22, GHSA-fx2h-pf6j-xcff. Dev server/build only; updated to 8.4.2, and the records cleared.

## fflate GHSA-3xf2-c6c2-98qc

- Installed version and lock entry: `fflate` 0.8.4, resolved as `@types/three` → optional peer of Anime.js; no duplicate version was found. Package integrity is recorded in `package-lock.json`.
- Project source has no direct import of npm `fflate`; Three's model add-ons include an internal bundled `fflate.module.js`.
- No arbitrary model/archive import path was added. Spatial Studio creates geometry only from closed primitive/material enums and numeric bounds; it does not accept URLs, user archive bytes, shaders, callbacks, or JavaScript.
- The advisory does not name a confirmed fixed release. Therefore 0.8.4 is not described as vendor-confirmed fixed. Current evidence indicates no package-level user-controlled unzip path in this feature. If untrusted archive import is introduced later, keep it disabled until compressed and actual decompressed size, entry count, expansion ratio, memory, duration, nesting, and path constraints are enforced.

## Spatial Motion controls and resource boundary

- Contract bounds are checked before the preview allocates any Three resources: 64 instances/layer, 256 total, dimensions 0.05–5, position ±20, rotation ±720°, scale 0.01–8, closed geometry/material/light/distribution enums.
- Three scene, camera, renderer, geometry, material, lights and `InstancedMesh` are owned by the preview extension. Only allow-listed numeric Motion track properties reach Anime.js; no Game/Player/world scene, gameplay camera, physics, inventory, credentials, other user data, arbitrary shader or callback is exposed.
- `updateConfig` reuses the timeline targets. Geometry/material are replaced only when those fields change; dispose releases geometry, material, mesh, ResizeObserver and renderer. The editor camera remains local to preview.
- Residual functional limits: normal game/DeathScreen renderer does not yet consume spatial config; Auto-Key exact timestamps are not supported by Motion v2; real map persistence and import/export UI round-trip have not been authenticated and tested in this session. Do not mark the full Spatial release complete until these are addressed.
