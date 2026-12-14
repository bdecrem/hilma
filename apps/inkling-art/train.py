"""LoRA training with Unsloth, kept alive across rounds so the model loads once.

python train.py --rounds 0,1 --data /work/data --adapters /work/adapters
For each round r it waits for <data>/train_r<r>.jsonl, trains the same LoRA further on it,
saves <adapters>/lora<r+1>, and writes <adapters>/lora<r+1>/DONE.
Attention projections only (q, k, v, o): NVIDIA's notes say that is the adapter vLLM can serve.
"""
import argparse, json, os, time
from unsloth import FastModel
from unsloth.chat_templates import train_on_responses_only
from trl import SFTTrainer, SFTConfig
from datasets import Dataset

ap = argparse.ArgumentParser()
ap.add_argument("--rounds", default="0,1")
ap.add_argument("--data", required=True)
ap.add_argument("--adapters", required=True)
ap.add_argument("--model", default="unsloth/Inkling-2-Mini")
ap.add_argument("--max-len", type=int, default=4096)
ap.add_argument("--rank", type=int, default=16)
ap.add_argument("--lr", type=float, default=1e-4)
a = ap.parse_args()

t0 = time.time()
model, tokenizer = FastModel.from_pretrained(model_name=a.model, max_seq_length=a.max_len,
                                             load_in_4bit=True, full_finetuning=False)
print(f"loaded in {time.time()-t0:.0f}s", flush=True)
try:
    model = FastModel.get_peft_model(model, target_modules=["q_proj", "k_proj", "v_proj", "o_proj"],
                                     r=a.rank, lora_alpha=a.rank, lora_dropout=0, bias="none",
                                     use_gradient_checkpointing="unsloth", random_state=3407)
except Exception as e:
    print("explicit target_modules failed:", str(e)[:300], flush=True)
    names = sorted({n.split(".")[-1] for n, _ in model.named_modules() if "attn" in n})
    print("attention module names:", names[:40], flush=True)
    raise
model.print_trainable_parameters()
tok = getattr(tokenizer, "tokenizer", tokenizer)

for r in [int(x) for x in a.rounds.split(",")]:
    path = os.path.join(a.data, f"train_r{r}.jsonl")
    while not os.path.exists(path + ".ready"):
        time.sleep(5)
    rows = [json.loads(l) for l in open(path)]
    texts = [tokenizer.apply_chat_template(x["messages"], tokenize=False, add_generation_prompt=False,
                                           reasoning_effort="none") for x in rows]
    texts = [t for t in texts if len(tok(t, add_special_tokens=False).input_ids) <= a.max_len]
    if not texts:
        print(f"round {r}: no examples", flush=True)
        continue
    ds = Dataset.from_dict({"text": texts})
    epochs = 2 if r == 0 else 1
    cfg = dict(train_dataset=ds, args=SFTConfig(
        dataset_text_field="text", max_length=a.max_len, per_device_train_batch_size=1,
        gradient_accumulation_steps=4, warmup_steps=3, num_train_epochs=epochs, learning_rate=a.lr,
        logging_steps=1, optim="adamw_8bit", weight_decay=0.001, lr_scheduler_type="linear",
        seed=3407, output_dir=f"/work/outputs/r{r}", report_to="none", save_strategy="no"))
    try:
        trainer = SFTTrainer(model=model, tokenizer=tokenizer, **cfg)
    except TypeError:
        trainer = SFTTrainer(model=model, processing_class=tokenizer, **cfg)
    try:
        trainer = train_on_responses_only(trainer, instruction_part="<|message_user|>", response_part="<|message_model|>")
    except Exception as e:
        print("train_on_responses_only failed, training on whole text:", str(e)[:300], flush=True)
    t1 = time.time()
    stats = trainer.train()
    out = os.path.join(a.adapters, f"lora{r+1}")
    model.save_pretrained(out)
    tokenizer.save_pretrained(out)
    json.dump({"round": r, "examples": len(texts), "epochs": epochs, "secs": round(time.time() - t1),
               "loss": stats.training_loss, "log": trainer.state.log_history},
              open(os.path.join(out, "train_log.json"), "w"))
    open(os.path.join(out, "DONE"), "w").write("ok")
    print(f"round {r}: {len(texts)} examples, {epochs} epochs, {time.time()-t1:.0f}s, loss {stats.training_loss:.3f} -> {out}", flush=True)
print("train.py finished", flush=True)
