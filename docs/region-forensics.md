# Grimoire region analysis

This experimental integration adds a supervised Tiny U-Net that predicts a pixel heatmap for synthetic rectangular splices. The existing whole-image detector remains separate. A heatmap cannot establish that an image was edited or who made it.

## Run

From the repository root, install the existing backend requirements, then start the FastAPI app with uvicorn backend.main:app --port 8000. Open http://127.0.0.1:8000/forensics. The prototype checkpoint is packaged at backend/model/grimoire_localizer.npz.b64. Set GRIMOIRE_LOCALIZER_PATH to override it. The existing whole-image detector still requires its original model files.

## API

- POST /api/localize accepts multipart field file. JPEG, PNG and WebP are supported up to 8 MB and 20 megapixels. It returns base64 PNG heatmap and overlay images. This route processes uploads in memory.
- GET /api/localizer-health reports checkpoint presence.
- GET /api/localizer-evaluation returns the recorded evaluation report.
- GET /forensics serves the viewer and evaluation dashboard.

## Evaluation

The packaged model was trained on 320 synthetic examples, with source-disjoint validation and test photos. The test contains 72 edited and 24 clean synthetic examples drawn from two source images. Held-out mean IoU was 0.263 and Dice was 0.323. The clean pixel false-positive rate was 0.047. Half of the clean images had more than 1% of pixels above the 0.5 threshold. The zero-mask baseline has zero IoU and zero false positives.

Run python scripts/evaluate_localization.py after installing numpy, pillow, torch and scikit-image. The CI gate uses a minimum IoU of 0.20 and a maximum clean-image flag rate of 0.75 for regression detection on this small synthetic benchmark. These thresholds are provisional. GitHub Actions also runs the API tests. The test sources may be downloaded by scikit-image on first use.

Training is in backend/grimoire_localization.py. The cloud experiment is in [Grimoire Localization Lab](https://colab.research.google.com/drive/1g7FS-up2X5bZv-NDFBQgq51CdPuxGAka). The training code saves a PyTorch checkpoint. The portable checkpoint stores float16 arrays in a compressed NumPy archive encoded as base64 text and loads them for float32 inference. The report is in docs/grimoire_eval.json.

## Limitations

Training masks are exact for generated rectangle pastes. Resizing to 96 by 96 loses small edits and distorts aspect ratio. The split separates source photos and contains few distinct originals. No real-world manipulation benchmark has been validated. Evaluate licensed, source-disjoint real manipulation masks and compare against established localization baselines before deployment. This branch has not been deployed to the hosted Space.
