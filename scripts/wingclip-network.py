# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy==2.4.3", "onnx==1.23.2", "onnxruntime==1.32.0", "pillow==13.0.0"]
# ///
"""Rebuild with `uv run scripts/wingclip-network.py /path/to/wingdex/public/models`.

WingDex 5673d0f1. The PNG is the exact RGB input after bicubic resize to 248
on the short side and a 224px center crop. No model or Python needed by Hugo.
"""

import json
import sys
from pathlib import Path

import numpy as np
import onnx
import onnxruntime as ort
from PIL import Image

post = Path(__file__).resolve().parents[1] / "content/posts/wingdex"
photo = np.asarray(Image.open(post / "egret-input.png").convert("RGB"))
assert photo.shape == (224, 224, 3)
pixels = (photo / 255 - [0.48145466, 0.4578275, 0.40821073]) / [
    0.26862954, 0.26130258, 0.27577711
]
models = Path(sys.argv[1])
model = onnx.load(models / "wingclip_visual_int8.onnx")
blocks = [f"/visual/blocks/blocks.{i}" for i in range(12)]
layers = ["/visual/norm_pre/LayerNormalization_output_0"] + [f"{b}/Add_1_output_0" for b in blocks]
attention = [f"{b}/attn/Softmax_output_0" for b in blocks]
pooled = "/visual/Gather_1_output_0"
for name in [*layers, pooled, *attention]:
    model.graph.output.append(onnx.helper.make_tensor_value_info(name, onnx.TensorProto.FLOAT, None))
session = ort.InferenceSession(model.SerializeToString(), providers=["CPUExecutionProvider"])
image = pixels.transpose(2, 0, 1)[None].astype("float32")
outputs = session.run([*layers, pooled, "embedding", *attention], {"image": image})
states = outputs[:len(layers)]
summary, embedding, *heads = outputs[len(layers):]
assert np.shape(states) == (13, 1, 197, 512)
assert np.shape(heads) == (12, 1, 8, 197, 197)
assert summary.shape == (1, 512) and embedding.shape == (1, 768)

# The classifier stores all quantized rows, then all float scales. Its last
# row is the separate bird/not-bird probe, not a candidate species.
labels = json.loads((models.parents[1] / "src/lib/taxonomy.json").read_text())
assert len(labels) == 10994
raw = np.fromfile(models / "text_classifier_int8.bin", dtype="i1")
rows = len(labels) + 1
weights = raw[:rows * 768].reshape(rows, 768)
scales = raw[rows * 768:].view("<f4")
classifier = weights[:-1] * scales[:-1, None]
scores = classifier @ (embedding[0] / np.linalg.norm(embedding))
print("Photo only:", [labels[i][0] for i in scores.argsort()[-5:][::-1]])
names = [label[0] for label in labels]
egrets = [names.index(name) for name in ("Chinese Egret", "Little Egret")]
assert scores.argmax() == egrets[0]


def intensity(values):
    return np.rint(np.clip(values / np.percentile(values, 99.8), 0, 1) * 255).astype("u1")


trace = bytearray()
for state in states:
    cls, patches = state[0, 0], state[0, 1:]
    # Remove the component common to the image. Keep the strongest ~3%
    # of patch/channel differences so we can see through the volumes.
    delta = np.abs(patches - np.median(patches, axis=0))
    indices = np.argsort(delta.ravel())[-3072:]
    patch, channel = np.divmod(indices, 512)
    # Three bytes per point: patch index, low channel byte, then the
    # high channel bit and seven bits of within-layer contrast.
    low, high = np.percentile(delta.flat[indices], [0, 98])
    contrast = np.rint(np.clip((delta.flat[indices] - low) / (high - low), 0, 1) ** .6 * 127)
    points = np.column_stack((patch, channel % 256, (channel // 256) * 128 + contrast))
    trace.extend(points.astype("u1").tobytes())
    trace.extend(intensity(np.abs(cls)).tobytes())

trace.extend(intensity(np.abs(summary)).tobytes())
trace.extend(intensity(np.abs(embedding)).tobytes())
trace.extend(scores.astype("<f4").tobytes())

# Row zero is the class token's attention to the image. The remaining
# rows show each patch's strongest other patches, without renormalizing.
for block in heads:
    mean = block[0].mean(axis=0)
    patches = mean[1:, 1:]
    np.fill_diagonal(patches, 0)
    keys = patches.argsort(axis=1)[:, -1:-5:-1]
    weights = np.take_along_axis(patches, keys, axis=1)
    trace.extend(keys.astype("u1").tobytes())
    trace.extend(np.rint(weights * 65535).astype("<u2").tobytes())
    trace.extend(mean[0, 1:].astype("<f4").tobytes())

trace.extend(np.asarray(egrets, dtype="<u2").tobytes())
(post / "egret-network.bin").write_bytes(trace)
