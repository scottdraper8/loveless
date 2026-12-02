# Loveless

Loveless is part of the projects directory at `https://projects.scottdraper.io/`.
Open [Loveless](https://projects.scottdraper.io/loveless) to see the current data
status, or read the [methodology and
limitations](https://projects.scottdraper.io/loveless/methodology). When an
authorized dataset is available, the dashboard will show relationship-theme
evidence for Billboard Hot 100 history.

## Current availability

There is no authorized dataset published right now. The dashboard therefore
shows its closed-data message, and charts and song details are unavailable. This
is a statement about publication status. It does not mean that lyrics are
missing from the underlying songs or records.

The project has not approved a source and use for a public analytical release.
Chart records and any lyric-based analysis remain withheld until the source
rights and the release contents have been reviewed. No full lyrics are
published. The software license below does not grant rights to chart data,
recordings, lyrics, or other third-party material.

## How to read the dashboard

When an authorized release is available, the dashboard will offer two chart
bases:

- **Year-end songs** count a song once in each year, using its best chart rank
  for that year.
- **Weekly chart appearances** count every week a song appears. A longer chart
  run therefore contributes more observations.

Theme shares use only observations with usable theme evidence. Records marked
**abstained** or **unclassified** are left out of that denominator. A coverage
view compares classified observations with the chart records in the selected
view. An unclassified record says only that this release did not classify it; it
does not show that lyrics are absent.

The code's theme method is a simple word-pattern baseline for a future authorized
release. Its scores are exploratory signals, not human-validated meanings,
calibrated probabilities, or a reliable description of every song. Chart sources
can be incomplete, and song matching, ambiguous language, and missing or unclear
evidence can affect results. The charts describe the released records; they do
not show why a trend happened or represent every song people heard.

## License and notices

The Loveless project code is licensed under the GNU Affero General Public
License, version 3 only (`AGPL-3.0-only`). The complete license text is in
[`LICENSE`](LICENSE). This software is provided without warranty under that
license. The license covers this project's code; it does not relicense or grant
rights to third-party content or data.

Copyright © 2026 Scott Draper.
