# Grimoire region analysis

The feature branch adds two experimental region-analysis modes alongside the existing whole-image detector. Neither mode can establish authenticity or reliably identify an edited region.

## Run

From the repository root, install backend/requirements.txt and start the app with `uvicorn backend.main:app --port 8000`. Open `http://127.0.0.1:8000/forensics`. The existing whole-image detector still requires its original model files. The neural checkpoint is packaged in backend/model. Set GRIMOIRE_LOCALIZER_PATH to override it.

## Modes and limits

The Tiny U-Net was trained on synthetic rectangular splices. Validation selected a threshold of 1.00, so automatic region marking is disabled. The raw signal is available for research in the viewer. The optional SIFT copy-move mode finds geometrically similar regions. It marks both matching regions and cannot determine which was pasted. Natural repetition can trigger it. Images are processed in memory with an 8 MB and 20 megapixel limit, and previews are bounded to 1024 pixels per side. Concurrent analysis requests can receive HTTP 429.

## API

- POST /api/localize accepts multipart field file and returns diagnostic PNGs and calibration status.
- POST /api/copy-move returns a correspondence mask and overlay for research.
- GET /api/localizer-health reports checkpoint presence.
- GET /api/localizer-evaluation returns recorded results.
- GET /forensics serves the viewer.

## Results

The original synthetic test reached 0.263 mean IoU and 0.323 Dice at threshold 0.5. Half of clean images were flagged. A fresh synthetic test reached 0.228 IoU and flagged 66.7% of clean images. See [synthetic report](grimoire_eval.json) and [calibration](../backend/model/localizer_calibration.json).

The external COVERAGE research audit used 100 manipulated and 100 clean images. At threshold 0.5 the neural model achieved 0.065 IoU and flagged 96% of clean images. The SIFT baseline achieved 0.182 IoU and flagged 53% of clean images. These results do not support reliable forensic decisions. The external set was not used for training or threshold selection. See [recorded audit](coverage_audit.json).

## Reproduce

Run `python scripts/calibrate_localization.py` for the synthetic calibration experiment. For the external audit install torch, numpy, pillow, datasets, huggingface_hub and opencv-python-headless, then run `python scripts/audit_coverage.py --output coverage-results.json`. GitHub Actions runs the API tests and research audit. The audit downloads the pinned [COVERAGE dataset](https://huggingface.co/datasets/ThaneJoss/COVERAGE); its original terms restrict use to non-commercial research. No dataset images are redistributed here.
