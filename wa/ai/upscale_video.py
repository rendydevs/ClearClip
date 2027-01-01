#!/usr/bin/env python3
"""
Optional Real-ESRGAN video upscale stage for low-resolution clips.

The SRVGGNetCompact architecture below follows Real-ESRGAN
(https://github.com/xinntao/Real-ESRGAN, BSD-3-Clause, Xintao Wang et al.).
Weights are not bundled; run scripts/setup-ai-sr.sh to download
realesr-general-x4v3.pth. Frames are piped as raw RGB so no frame images are
written to disk. The output is a 1080x1920, 30 fps H.264 master.
"""

import argparse
import os
import subprocess
import sys
import time

import numpy as np
import torch
from torch import nn
from torch.nn import functional as F


class SRVGGNetCompact(nn.Module):
    def __init__(
        self,
        num_in_ch=3,
        num_out_ch=3,
        num_feat=64,
        num_conv=32,
        upscale=4,
        act_type="prelu",
    ):
        super().__init__()
        self.upscale = upscale
        self.body = nn.ModuleList()
        self.body.append(nn.Conv2d(num_in_ch, num_feat, 3, 1, 1))
        if act_type == "relu":
            activation = nn.ReLU(inplace=True)
        elif act_type == "prelu":
            activation = nn.PReLU(num_parameters=num_feat)
        elif act_type == "leakyrelu":
            activation = nn.LeakyReLU(negative_slope=0.1, inplace=True)
        else:
            raise ValueError(f"unsupported activation: {act_type}")
        self.body.append(activation)

        for _ in range(num_conv):
            self.body.append(nn.Conv2d(num_feat, num_feat, 3, 1, 1))
            if act_type == "relu":
                activation = nn.ReLU(inplace=True)
            elif act_type == "prelu":
                activation = nn.PReLU(num_parameters=num_feat)
            else:
                activation = nn.LeakyReLU(negative_slope=0.1, inplace=True)
            self.body.append(activation)

        self.body.append(
            nn.Conv2d(num_feat, num_out_ch * upscale * upscale, 3, 1, 1)
        )
        self.upsampler = nn.PixelShuffle(upscale)

    def forward(self, x):
        out = x
        for layer in self.body:
            out = layer(out)
        out = self.upsampler(out)
        base = F.interpolate(x, scale_factor=self.upscale, mode="nearest")
        out += base
        return out


def read_exact(stream, size):
    chunks = []
    remaining = size
    while remaining > 0:
        chunk = stream.read(remaining)
        if not chunk:
            break
        chunks.append(chunk)
        remaining -= len(chunk)
    return b"".join(chunks)


def tail(path):
    try:
        with open(path, "r", encoding="utf-8", errors="replace") as handle:
            lines = handle.read().strip().splitlines()
        return " | ".join(lines[-6:])
    except OSError:
        return ""


def parse_args():
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--model", required=True)
    parser.add_argument("--width", type=int, required=True)
    parser.add_argument("--height", type=int, required=True)
    parser.add_argument("--fps", type=int, default=30)
    parser.add_argument("--duration", type=float, required=True)
    parser.add_argument("--start", type=float, default=0.0)
    parser.add_argument("--audio", default="0")
    parser.add_argument("--ffmpeg", default="ffmpeg")
    parser.add_argument("--target-width", type=int, default=1080)
    parser.add_argument("--target-height", type=int, default=1920)
    parser.add_argument("--crf", type=int, default=17)
    parser.add_argument("--preset", default="slow")
    parser.add_argument("--audio-kbps", type=int, default=192)
    parser.add_argument("--maxrate", default="12M")
    return parser.parse_args()


def main():
    args = parse_args()
    torch.set_grad_enabled(False)
    device = torch.device(
        "mps" if torch.backends.mps.is_available() else "cpu"
    )
    model = SRVGGNetCompact()
    checkpoint = torch.load(args.model, map_location="cpu", weights_only=True)
    state = checkpoint.get("params_ema") or checkpoint.get("params")
    model.load_state_dict(state, strict=True)
    model.eval().to(device)

    scale = model.upscale
    in_w, in_h = args.width, args.height
    out_w, out_h = in_w * scale, in_h * scale
    frame_bytes = in_w * in_h * 3
    output_dir = os.path.dirname(os.path.abspath(args.output))
    os.makedirs(output_dir, exist_ok=True)
    decode_log = os.path.join(output_dir, "ai-decode.log")
    encode_log = os.path.join(output_dir, "ai-encode.log")

    decode_cmd = [
        args.ffmpeg,
        "-hide_banner",
        "-loglevel",
        "error",
        "-ss",
        f"{args.start:.3f}",
        "-i",
        args.input,
        "-vf",
        f"fps={args.fps},hqdn3d=1.5:1:3:2",
        "-t",
        str(args.duration),
        "-f",
        "rawvideo",
        "-pix_fmt",
        "rgb24",
        "pipe:1",
    ]

    encode_cmd = [
        args.ffmpeg,
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "rgb24",
        "-s",
        f"{out_w}x{out_h}",
        "-r",
        str(args.fps),
        "-i",
        "pipe:0",
    ]
    has_audio = args.audio == "1"
    if has_audio:
        encode_cmd += [
            "-ss",
            f"{args.start:.3f}",
            "-i",
            args.input,
            "-map",
            "0:v:0",
            "-map",
            "1:a:0",
        ]
    else:
        encode_cmd += ["-map", "0:v:0"]

    maxrate = args.maxrate
    bufsize = maxrate
    if maxrate.endswith("M"):
        try:
            bufsize = f"{float(maxrate[:-1]) * 2:g}M"
        except ValueError:
            bufsize = maxrate

    encode_cmd += [
        "-vf",
        (
            f"scale={args.target_width}:{args.target_height}:"
            "force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos,"
            f"pad={args.target_width}:{args.target_height}:(ow-iw)/2:(oh-ih)/2:color=black,"
            "format=yuv420p"
        ),
        "-c:v",
        "libx264",
        "-preset",
        args.preset,
        "-crf",
        str(args.crf),
        "-profile:v",
        "high",
        "-level",
        "4.1",
        "-pix_fmt",
        "yuv420p",
        "-maxrate",
        maxrate,
        "-bufsize",
        bufsize,
        "-r",
        str(args.fps),
        "-fps_mode",
        "cfr",
        "-g",
        str(args.fps * 2),
    ]
    if has_audio:
        encode_cmd += [
            "-c:a",
            "aac",
            "-b:a",
            f"{args.audio_kbps}k",
            "-ac",
            "2",
            "-ar",
            "48000",
        ]
    else:
        encode_cmd += ["-an"]
    encode_cmd += [
        "-map_metadata",
        "-1",
        "-movflags",
        "+faststart",
        "-t",
        str(args.duration),
        args.output,
    ]

    with open(decode_log, "wb") as decode_err, open(encode_log, "wb") as encode_err:
        decoder = subprocess.Popen(
            decode_cmd, stdout=subprocess.PIPE, stderr=decode_err
        )
        encoder = subprocess.Popen(
            encode_cmd, stdin=subprocess.PIPE, stderr=encode_err
        )
        started = time.time()
        frames = 0
        try:
            while True:
                raw = read_exact(decoder.stdout, frame_bytes)
                if len(raw) == 0:
                    break
                if len(raw) != frame_bytes:
                    raise RuntimeError("decoder returned a partial frame")
                image = (
                    np.frombuffer(raw, dtype=np.uint8)
                    .reshape(in_h, in_w, 3)
                    .copy()
                )
                tensor = (
                    torch.from_numpy(image)
                    .to(device=device, dtype=torch.float32)
                    .div_(255.0)
                    .permute(2, 0, 1)
                    .unsqueeze(0)
                )
                with torch.inference_mode():
                    result = model(tensor)
                    out = (
                        result.squeeze(0)
                        .clamp(0.0, 1.0)
                        .mul(255.0)
                        .round()
                        .to(torch.uint8)
                        .permute(1, 2, 0)
                        .contiguous()
                        .cpu()
                        .numpy()
                    )
                encoder.stdin.write(out.tobytes())
                frames += 1
                if frames % 30 == 0:
                    print(
                        f"[ai] {frames} frame diproses ({time.time() - started:.1f} dtk)",
                        file=sys.stderr,
                        flush=True,
                    )
                if frames % 180 == 0 and device.type == "mps":
                    torch.mps.empty_cache()
        finally:
            try:
                encoder.stdin.close()
            except OSError:
                pass
            decoder.stdout.close()

        decode_code = decoder.wait()
        encode_code = encoder.wait()

    if decode_code != 0:
        raise RuntimeError(f"ffmpeg decode gagal: {tail(decode_log)}")
    if encode_code != 0:
        raise RuntimeError(f"ffmpeg encode gagal: {tail(encode_log)}")
    if frames == 0:
        raise RuntimeError("tidak ada frame yang bisa diproses")

    print(
        f"AI_SR_DONE frames={frames} seconds={time.time() - started:.1f} device={device.type}",
        file=sys.stderr,
        flush=True,
    )


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:  # noqa: BLE001 - surface a clear message to Node
        print(f"AI_SR_ERROR: {exc}", file=sys.stderr, flush=True)
        sys.exit(1)
