# Grimoire — AI Image Detector

## Experimental region analysis

The feature branch includes a research viewer for a synthetic-trained Tiny U-Net and optional SIFT copy-move matching. Validation did not support a useful neural threshold, so automatic marking is disabled. On the external COVERAGE audit the SIFT baseline flagged 53% of clean images and cannot determine which matching region was pasted. Neither mode establishes authenticity. See [setup and limitations](docs/region-forensics.md) and the [external audit](docs/coverage_audit.json).

![Grimoire, with a magnifying glass as the letter o. AI image detector and dataset checker](docs/banner.svg)

**Check an image, inspect its file information, compare re-sent versions, and audit a dataset for file-property shortcuts.**

[Open Grimoire](https://venkatasriharika-detector-audit-lab.hf.space/)

Grimoire combines image scoring with tools that make its inputs and test results easier to inspect.

## What you can do

| Tool | What it does |
|---|---|
| **Check a photo** | Scores one photo and provides a verdict, report download, or batch check for up to 10 images. |
| **Inspect origin and file details** | Reads Content Credentials when present, plus format, dimensions and available camera, date and location fields. |
| **Forward it** | Creates repeatedly recompressed copies in your browser so you can compare visual changes. It does not score the copies. |
| **Dataset checker** | Tests whether format, file size and dimensions alone can predict Real and AI folder labels. |
| **Results** | Presents the project’s reported measurements and test groups. |

## How image scoring works

The FastAPI backend in this repository extracts features with a frozen CLIP ViT-L/14 vision model and uses a trained logistic-regression classifier to produce a score from 0 to 1. The model uses class-token features from hidden-state layers 12, 16, 20 and 24.

For scoring, the backend:

1. Applies EXIF orientation and converts the image to RGB.
2. Fits the image within 1024 × 1024 pixels.
3. Saves JPEG copies at quality 90 and then quality 65.
4. Takes the 224 × 224 centre crop and applies CLIP normalization.
5. Passes the resulting features to the classifier at backend/model/best_model.joblib.

The classifier sees only the centre crop. A large image’s outer regions are not included in its score.

| Score | Verdict |
|---|---|
| Below 0.4 | No strong AI signs found. It could still be AI. |
| 0.4–0.6 | Unsure |
| Above 0.6 | Looks AI to this model |

A score is a model signal, not a verified probability or proof of who created an image. The checker is made for photos; charts, posters and screenshots are unreliable. The two “Try it yourself” cards use preset answers rather than live model checks.

## Reported results

These measurements apply to the test groups listed here. They are not a guarantee for other image sources.

| Test group | Reported result |
|---|---|
| Familiar-source test, with AI generators represented in training | 95% accuracy |
| Unseen image set 1 | 75% balanced accuracy; AI recall 81%; real recall 70% |
| Unseen image set 2 | 76% balanced accuracy; AI recall 69%; real recall 83% |

Balanced accuracy is the average of AI recall and real recall. Recall is the share of images in a class identified correctly.

A separate 40-image test was reported as follows:

| Actual class | Likely AI | Unsure | No signs |
|---|---:|---:|---:|
| AI (20) | 18 | 2 | 0 |
| Real (20) | 0 | 9 | 11 |

The evaluation files for these results are not included in this repository.

## Dataset checker

The checker reads image format, file size, width and height in your browser. It uses five-fold cross-validation with simple decision stumps to test whether those properties can predict folder labels. It does not inspect image pixels. Each class accepts 20 to 500 files.

In the example check, 100 Real and 100 AI images were readable. The Real examples were JPEG and the AI examples were PNG; file properties separated all 200 labels. This flags a shortcut in that sample. It is separate from the image detector’s accuracy and does not establish that an entire dataset is invalid.

## Origin records and privacy

Origin records and camera metadata are separate from image scores. Missing information does not establish whether an image is real or AI-generated. A record or camera field alone does not establish who created an image.

The dataset checker reads files in your browser. For image scoring, the selected image is sent to the backend for processing. The local FastAPI /api/stress route writes check records, including filename, file fingerprint, size and score, to SQLite. The hosted /stress handler does not write those records. The local case routes have no sign-in.

## API and deployment

The local FastAPI service in backend/main.py provides:

| Route | Purpose |
|---|---|
| GET /api/health | Model readiness |
| POST /api/origin | Content Credentials and file metadata |
| POST /api/stress | Image scoring and local check record |
| POST /api/score | Short scoring response |
| GET /api/cases and GET /api/cases/{id} | Read saved local check records |

The hosted Space starts through backend/app.py and exposes the scoring function through a Gradio endpoint named /stress. The repository contains both the local API and hosted entry point.

## Run locally

From the repository root, install the backend dependencies and launch FastAPI:

~~~bash
python -m venv .venv
# Windows PowerShell: .venv\Scripts\Activate.ps1
# macOS/Linux: source .venv/bin/activate
pip install -r backend/requirements.txt
uvicorn backend.main:app --port 8000
~~~

Open http://127.0.0.1:8000. For local scoring, place the classifier and vision-model weights in backend/model/ using the filenames expected by backend/main.py. Model weights and bundled example images are not included in this repository. The hosted entry point also uses Gradio and Hugging Face Spaces packages.

## Project structure

| Path | Purpose |
|---|---|
| frontend/ | Website, scripts, styles, assets and vendor libraries |
| backend/main.py | Image preparation, scoring, origin checks and FastAPI routes |
| backend/app.py | Hosted Space entry point |
| docs/banner.svg | Project banner |

## Scope

- The score is based on a 224 × 224 centre crop; the rest of a large image is not scored.
- Charts, posters and screenshots are outside the intended photo use case.
- Scores are not probabilities and cannot establish authorship or authenticity.
- Reported balanced accuracy on the two unseen sets is 75% and 76%; performance varies by source.
- The dataset checker diagnoses file-property shortcuts; it does not validate image content or dataset labels.
