# Judge self-agreement

Run en-fast-2026-10-23. Each repeated chunk was scored twice by independent judges who never saw each other's scores (same guide, same blind labels).

| Chunk | Answers | Pearson r | Mean abs. difference | Within 5 points | Within 10 points | Model-order agreement (Spearman) | Mean score 1st / 2nd |
|---|---|---|---|---|---|---|---|
| grammar-en-12 | 311 | 0.980 | 1.3 | 97% | 100% | 0.991 | 95.2 / 94.3 |
| humanize-en-05 | 320 | 0.958 | 3.8 | 73% | 93% | 0.979 | 72.3 / 74.0 |
| tone-en-05 | 307 | 0.948 | 2.2 | 92% | 99% | 0.976 | 88.5 / 89.3 |

Reading it: Pearson r near 1 means the two judges order the answers alike; a small mean difference means they use the scale alike; the Spearman column asks the question that matters for the benchmark: do the two judgings put the models in the same order?
