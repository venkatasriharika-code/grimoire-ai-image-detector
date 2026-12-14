# Grimoire AI Image Detector

![Grimoire, with a magnifying glass as the letter o. AI image detector and dataset checker](docs/banner.svg)

**Check whether an image shows signs of AI generation, see what re-sending does to its pixels, and test a dataset for file-property shortcuts.**

**[Open the live app](https://venkatasriharika-detector-audit-lab.hf.space/)**

> The detector provides an image assessment, not proof of who created the image.

## Contents

- [Quick start](#quick-start)
- [Features](#features)
- [How a photo is checked](#how-a-photo-is-checked)
- [Reported results](#reported-results)
- [Dataset checker](#dataset-checker)
- [Origin records and metadata](#origin-records-and-metadata)
- [Architecture](#architecture)
- [API and stored data](#api-and-stored-data)
- [Running locally](#running-locally)
- [Limitations](#limitations)
- [Not yet verified](#not-yet-verified)

## Quick start

1. Open the [live app](https://venkatasriharika-detector-audit-lab.hf.space/) and go to **Check a photo**.
2. Upload a JPG, PNG or WebP image (up to 8 MB).
3. Read the verdict together with the [limitations](#limitations).

## Features

| Feature | What you get |
|---|---|
| **Check a photo** | A model verdict for one image, with a downloadable report, or a batch of up to 10 |
| **Origin and file details** | Content Credentials, format, dimensions, camera, date and location, when present |
| **Try a re-send** | A side-by-side with a repeatedly recompressed copy. Runs in your browser and scores neither image |
| **Dataset checker** | Shows whether format, file size and dimensions give away Real and AI labels |
| **Results** | The project’s reported measurements |

The site has five sections: Home, Check a photo, Dataset checker, Results and About.

## How a photo is checked

In the FastAPI backend included in this repository, a pretrained vision model, kept frozen (unchanged), turns the image into a list of numbers. A smaller classifier trained for this task turns those numbers into a score between 0 and 1. The hosted deployment is configured separately; see “Not yet verified” before assuming its implementation is identical.

The image is prepared in this order:

1. Correct its orientation using EXIF data.
2. Convert it to RGB.
3. Shrink it, if needed, to fit within 1024 × 1024.
4. Save it as JPEG at quality 90, then again at quality 65.
5. Take a 224 × 224 crop from the center.
6. Normalize the colors to the values the pretrained model expects.

The model therefore sees only the central crop. In a large photo, most of the picture is outside it.

The classifier uses summary features (the “class token”) from layers 12, 16, 20 and 24 of the vision model. It is loaded from `backend/model/best_model.joblib`.

### What the verdict means

| Score | Verdict shown |
|---|---|
| Below 0.4 | “No strong AI signs found. It could still be AI.” |
| 0.4 to 0.6 | “Unsure” |
| Above 0.6 | “Looks AI to this model” |

The score is not a verified probability that an image is AI-generated. The Check page is intended for photos; charts, posters and screenshots are unreliable.

The “Try it yourself” sample cards show preset answers. They are demonstrations, not live model checks.

## Reported results

These are the values the project displays. They describe the image model on the tests shown, not performance on every image.

| Test | Reported result |
|---|---|
| Familiar-source test (AI generators also represented in training) | 95% accuracy |
| Unseen image set 1 | 75% balanced accuracy (AI recall 81%, real recall 70%) |
| Unseen image set 2 | 76% balanced accuracy (AI recall 69%, real recall 83%) |

*Recall* is the share of a group identified correctly. *Balanced accuracy* is the average of AI recall and real recall.

A small 40-image test was also reported:

| Actual image | Likely AI | Unsure | No signs |
|---|---|---|---|
| AI (20) | 18 | 2 | 0 |
| Real (20) | 0 | 9 | 11 |

The evaluation files behind these figures are not in this repository.

## Dataset checker

The checker reads each file’s format, size, width and height in your browser. It trains very simple one-rule classifiers (decision stumps) on those properties, using five-fold testing: each file is predicted by a rule chosen without it. Image content is not used to make predictions. Each group needs 20 to 500 files.

In a live check of the bundled Tiny-GenImage example (100 Real, 100 AI), all 200 files were readable. The Real files were JPEG and the AI files were PNG, and the screen reported **100% separation**.

This means file properties alone separated the labels in that sample. It is a warning about a possible dataset shortcut. It is **not** the image detector’s accuracy, and it does not prove the whole source dataset is invalid.

## Origin records and metadata

These describe information stored in or with a file. They are separate from the model’s score. A missing record proves nothing: it does not show that an image is real or AI-generated. A record or camera field alone also does not establish who created the image.

## Architecture

```mermaid
flowchart LR
  A[Your browser] -->|photo| B[Python backend]
  B --> C[Image model: verdict]
  B --> D[Origin and file details]
  A --> E[Dataset checker, runs in the browser]
```

| Folder | Contents |
|---|---|
| `frontend/` | The web page (`index.html`), scripts, styles, assets, metadata and vendor libraries |
| `backend/main.py` | Image preparation, model scoring, origin checks and local API |
| `backend/app.py` | Entry point for the hosted Hugging Face version |

## API and stored data

| Route | Purpose | Data sent |
|---|---|---|
| `GET /api/health` | Reports whether the image model is ready | None |
| `POST /api/origin` | Reads provenance records and file metadata | Image as form field `file` |
| `POST /api/stress` | Scores an image (local server) | Image as form field `file` |
| `POST /api/score` | Scores an image with a shorter response (local server) | Image as form field `file` |
| `GET /api/cases`, `GET /api/cases/{id}` | Lists or reads saved check records | None |

The hosted version replaces `/api/stress` and `/api/score` with a Gradio endpoint named `/stress`, which receives the image as a base64 data URL in `image_data`.

**Stored data:** the local server’s `/api/stress` route saves a record of each check (including filename, file fingerprint, size and score) in a SQLite database. The case routes have no sign-in. The hosted `/stress` handler does not write these records.

## Running locally

**These steps are inferred from the code and have not been tested.**

The repository does not include the model files. Before starting, you need both the classifier (`best_model.joblib`) and the pretrained vision model’s weights in `backend/model/`, using the filenames set in `backend/main.py`.

From the repository root:

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements.txt
uvicorn backend.main:app --port 8000
```

Then open http://127.0.0.1:8000. The backend serves the frontend, so no separate frontend command is needed.

The bundled dataset example and sample images are also absent from the repository, so those buttons may not work locally. The hosted entry point, `backend/app.py`, additionally needs Gradio and the Hugging Face `spaces` package.

## Limitations

- **Only the centre is scored.** The model sees a 224 × 224 central crop, so most of a large photo is never examined.
- **Photos only.** Charts, posters and screenshots give unreliable results.
- **Scores are not probabilities.** A low score does not show that an image is real.
- **Unseen sources are harder.** Reported balanced accuracy falls to 75–76% on unseen image sets.
- **Missing metadata proves nothing.** It is not evidence either way.

## Not yet verified

- The training-data mix and provenance.
- Where the hosted app’s model files are stored.
- Whether the hosted app matches the code in this repository.
