# EMBAS 3.0 local release-candidate evidence

- 51 regression tests passed, including inherited 31 tests and 20 new tests.
- First pilot: 846.48 ms, ten stages succeeded (six delivery, four automated audit).
- Repeat pilot: 332.63 ms, six verified delivery cache hits, four freshly executed audit stages.
- Application: actual SQLite CRUD subset (create/list), persistence, invalid input, duplicate and SQL parameterization tests.
- WordPress: two installable-format ZIPs; CRC/header/structure, three PHP lint checks and escaped shortcode input test using an isolated WordPress-function harness. Not activated on a live WordPress site.
- Multimedia: actual SVG and H.264/AAC 1280x720 MP4, 2 seconds; ffprobe and full decode. No visual human quality sign-off.
- Automation: actual file copy, gzip derivative, source/hash and pending-approval verification; no remote gallery or live approval integration.
- Release: awaiting human approval; all model competency remains unassessed. Separate automated audit code is not independent qualified human auditing.

Timings are one cold and one warm local sample in this container, not production or model inference performance guarantees. The sample builds are minimal acceptance artifacts; they are not production-ready customer applications. See the node-level artifacts and hash maps. No external AI model was called, no account was changed, and no live Antigravity workspace was accessed.
