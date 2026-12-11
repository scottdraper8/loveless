# Loveless

Loveless is part of the projects directory at `https://projects.scottdraper.io/`.
Open [Loveless](https://projects.scottdraper.io/loveless) to see the current data
status, or read the [methodology and
limitations](https://projects.scottdraper.io/loveless/methodology).

## What it shows

Loveless charts relationship themes in Billboard Hot 100 songs: falling for
someone, affection, commitment, longing, conflict, breakup, loss, desire and
sexual content. A song can carry several themes at once, and every percentage
is shown next to the number of songs it came from.

Each released song is backed by lyric evidence. Text is matched by normalised
title and artist, and a song is judged only when the match is verified. Songs
with no match, ambiguous matches, instrumentals and provider errors are recorded
as unjudged, so missing evidence never turns into a theme.

## What a release is

A release covers either every song in the source's Hot 100 history or a
**stratified sample** of it. A sample takes the same number of evenly spaced
ranks from each song's best position in each year, so every year and every part
of the chart is represented without omitting deeper chart entries. The
limitations listed in the methodology page for each release state which case
applies and how many songs it contains. Records outside a sample are not
published at all.

Labels come from a fixed rubric of short, closed questions applied to matched
lyric text by a decision model. Each question is answered independently and the
labels are assembled in code, so the shares do not sum to one and there is no
fabricated per-song confidence. The dataset records the rubric version, the model
name, the evidence source, the match quality and the weakest probability among
the song's positive answers.

## How to read the dashboard

Two chart bases are available:

- **Each year's best rank** counts a song once in each year, using its best rank
  for that year. The source publishes no official Billboard year-end chart, so
  the interface never calls this a year-end ranking.
- **Weekly chart appearances** count every week a song appears, so a longer chart
  run contributes more observations.

Theme shares use judged observations as their denominator. Unjudged records are
counted in the coverage view instead, and a percentage near a small denominator
is shown with its judged count. A record marked unjudged says only that this
release did not classify it; it does not show that lyrics are absent.

The labels are structured readings of song text, not ground truth about what a
song means. There is no human-annotated validation set for this release, so
accuracy is unmeasured; the methodology page states what was checked instead.
Chart sources can be incomplete, and song matching, ambiguous language, missing
evidence and model behaviour can all affect results. The charts describe the
released records; they do not show why a trend happened or represent every song
people heard. Full lyrics are never published.

## Building a release

The pipeline is local and resumable:

```sh
pnpm pipeline:select-sample        # choose the stratified sample
pnpm pipeline:acquire-lyrics       # fetch and verify lyric evidence into .cache
pnpm pipeline:classify             # apply the rubric and store one judgment per song
pnpm pipeline:evaluate             # coverage, repeatability and optional labelled-set scores
pnpm pipeline:export-judgments     # commit-safe judgments and sample
pnpm pipeline:build-dataset        # join evidence to chart records
pnpm pipeline:validate             # validate the candidate
```

Lyric text stays in the ignored `.cache` directory. Committed judgments contain
labels, probabilities, statuses and a hashed provenance fingerprint, never lyric
text, which lets CI rebuild and validate the same release without network access
to lyric providers.

## Measuring label accuracy

Accuracy is unmeasured until people label a sample. The review sheet is blind:
it identifies each song and nothing else, never the model's labels, so the
reviewer is not anchored on the classifier being scored.

```sh
pnpm pipeline:export-review --size 200   # writes review.csv and review-lyrics/
# read .cache/loveless-data/review-lyrics/<songId>.txt for each row
# set reviewed to 1 and answer every theme with 1 or 0
pnpm pipeline:import-labels              # writes .cache/loveless-data/labels.jsonl
pnpm pipeline:evaluate                   # per-theme precision, recall and support
```

Lyric text for the sampled songs is copied next to the sheet; any song the
local cache no longer holds is acquired first. Rows left blank are skipped, and
a row marked reviewed must answer every theme. An existing sheet with reviewed
rows is never overwritten unless the command is run with `--force`. Compare at
least two independent reviewers before trusting a label.

## License and notices

The Loveless project code is licensed under the GNU Affero General Public
License, version 3 only (`AGPL-3.0-only`). The complete license text is in
[`LICENSE`](LICENSE). This software is provided without warranty under that
license. The license covers this project's code; it does not relicense or grant
rights to third-party content or data.

Copyright © 2026 Scott Draper.
