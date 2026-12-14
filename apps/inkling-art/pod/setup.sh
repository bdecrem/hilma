#!/bin/bash
# Runs inside the pod (image vllm/vllm-openai). Installs the renderer and the training venv,
# downloads the weights once, starts the vLLM servers and the trainer. Logs in /work/logs.
set -u
cd /work/code
mkdir -p /work/logs /work/runs /work/data /work/adapters
export HF_HOME=/work/hf HF_HUB_ENABLE_HF_TRANSFER=1
MODEL=unsloth/Inkling-2-Mini

apt-get install -y -q git python3.12-dev > /work/logs/apt.log 2>&1 || (apt-get update -q > /dev/null && apt-get install -y -q git python3.12-dev >> /work/logs/apt.log 2>&1)

# 1. renderer (system python of the vLLM image)
( pip install -q playwright pillow && playwright install --with-deps chromium ) > /work/logs/playwright.log 2>&1 &

# 2. training venv
( pip install -q uv && uv venv -q /work/ut --python 3.12 && . /work/ut/bin/activate && \
  uv pip install -q unsloth hf_transfer && \
  uv pip install -q transformers==5.24.0 && uv pip install -q --no-deps trl==1.15.0 && \
  uv pip install -q --no-deps --reinstall "unsloth_zoo @ git+https://github.com/unslothai/unsloth-zoo" "unsloth @ git+https://github.com/unslothai/unsloth" && \
  echo VENV_OK ) > /work/logs/venv.log 2>&1 &

# 3. weights, once
pip install -q hf_transfer > /dev/null 2>&1
hf download $MODEL > /work/logs/download.log 2>&1 || huggingface-cli download $MODEL >> /work/logs/download.log 2>&1
echo "weights done $(date)" >> /work/logs/download.log

# 4. vLLM: GPUs 0-2 base only, GPUs 3-5 base + runtime LoRA. GPU 6 spare, GPU 7 training.
for g in 0 1 2 3 4 5; do
  port=$((8000 + g))
  extra=""
  if [ $g -ge 3 ]; then extra="--enable-lora --max-lora-rank 16 --max-loras 2"; fi
  CUDA_VISIBLE_DEVICES=$g VLLM_ALLOW_RUNTIME_LORA_UPDATING=True nohup vllm serve $MODEL \
    --served-model-name base --port $port --max-model-len 8192 --gpu-memory-utilization 0.88 \
    --limit-mm-per-prompt '{"image":1}' --trust-remote-code $extra > /work/logs/vllm$g.log 2>&1 &
done

# 5. trainer, once the venv is there
( while ! grep -q VENV_OK /work/logs/venv.log 2>/dev/null; do sleep 5; done
  . /work/ut/bin/activate
  CUDA_VISIBLE_DEVICES=7 python train.py --rounds 0,1 --data /work/data --adapters /work/adapters ) > /work/logs/train.log 2>&1 &
echo "setup launched $(date)"
