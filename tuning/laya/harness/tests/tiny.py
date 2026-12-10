"""A tiny Laya checkpoint with random weights, built locally: Laya's architecture (a ModernBERT encoder under
``laya.common.DecisionModel``) at a few thousand parameters. Nothing is downloaded."""

from __future__ import annotations

import json
import os
from pathlib import Path

os.environ.setdefault("HF_HUB_OFFLINE", "1")
os.environ.setdefault("TRANSFORMERS_OFFLINE", "1")

SPECIAL = ["[PAD]", "[UNK]", "[CLS]", "[SEP]", "[MASK]"]
WORDS = (
    "does the request step clauses text ask to narrow rows matching a condition sort group by column show add hide "
    "keep only listed and rest clear or remove filters sorting grouping reset whole view grid refer its label an alias "
    "which value of mention if any no is mentioned want where true false neither yes kind change mainly for adds "
    "another level current rather than replace direction smallest earliest first largest latest z none these columns "
    "condition literals apply in what outer primary with inside it statement holds not region amount date status "
    "shipments orders customers question noul choice"
).split()


def build_tiny_checkpoint(directory: Path, seed: int = 0) -> Path:
    import torch
    from laya.common import DecisionModel
    from safetensors.torch import save_file
    from tokenizers import Tokenizer, models, normalizers, pre_tokenizers
    from transformers import AutoModel, ModernBertConfig, PreTrainedTokenizerFast

    directory.mkdir(parents=True, exist_ok=True)
    vocab = {t: i for i, t in enumerate(SPECIAL + sorted(set(WORDS)))}
    tok = Tokenizer(models.WordLevel(vocab=vocab, unk_token="[UNK]"))
    tok.normalizer = normalizers.Lowercase()
    tok.pre_tokenizer = pre_tokenizers.Sequence([pre_tokenizers.Whitespace(), pre_tokenizers.Punctuation()])
    fast = PreTrainedTokenizerFast(
        tokenizer_object=tok,
        unk_token="[UNK]",
        pad_token="[PAD]",
        cls_token="[CLS]",
        sep_token="[SEP]",
        mask_token="[MASK]",
    )
    fast.save_pretrained(str(directory / "tokenizer"))

    config = ModernBertConfig(
        vocab_size=len(vocab),
        hidden_size=32,
        intermediate_size=48,
        num_hidden_layers=2,
        num_attention_heads=2,
        max_position_embeddings=512,
        local_attention=32,
        pad_token_id=vocab["[PAD]"],
        cls_token_id=vocab["[CLS]"],
        sep_token_id=vocab["[SEP]"],
        bos_token_id=vocab["[CLS]"],
        eos_token_id=vocab["[SEP]"],
    )
    config.save_pretrained(str(directory / "encoder"))
    torch.manual_seed(seed)
    model = DecisionModel(AutoModel.from_config(config, attn_implementation="sdpa"), head_layers=1, n_act=1)
    # ModernBERT's own init is tiny, which leaves every option slot near the same logit; wider weights give a
    # random model whose answers differ from question to question, as the tests need.
    weights = {
        k: (torch.randn_like(v) * 0.5 if v.dim() >= 2 and k != "type_emb.weight" else v).detach().contiguous().clone()
        for k, v in model.state_dict().items()
    }
    save_file(weights, str(directory / "model.safetensors"))
    (directory / "rl_agent_config.json").write_text(
        json.dumps(
            {
                "encoder": "tiny-modernbert-built-locally",
                "head_layers": 1,
                "act_costs": {},
                "max_len": 256,
                "head_max_len": 128,
                "temperature": [1.0, 1.0, 1.0],
            }
        )
    )
    return directory
