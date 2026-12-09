# Cost of each Tibetan pipeline (tib-cost-2026-12-09-judged)

734 reviewed cases, 185,958 counted words (one syllable = 3 words; 84.4 syllables per case on average).
Billed = what OpenRouter charged in this run. "No cache" and "prompt cached" recompute every call from its tokens at the prices measured on 2026-12-09.

| Pipeline | AI calls | Skipped AI | Failed | Cache share of input | $ per 1,000 checks (billed) | $ per 1M words billed | no cache | prompt cached |
|---|---|---|---|---|---|---|---|---|
| rules-only | 0 | 734 | 0 | – | 0 | 0 | – | – |
| deepseek-v4-flash/app | 854 | 0 | 0 | 66% | 0.1511 | 0.596 | 0.959 | 0.503 |
| deepseek-v4-flash/gate-app | 788 | 66 | 0 | 66% | 0.1389 | 0.548 | 0.879 | 0.46 |
| deepseek-v4-flash/rules-first | 732 | 0 | 2 | 74% | 0.1342 | 0.53 | 0.908 | 0.5 |
| deepseek-v4-flash/gate-rules-first | 666 | 66 | 2 | 73% | 0.1243 | 0.491 | 0.827 | 0.457 |
| deepseek-v4.1-flash-1017/app | 814 | 0 | 2 | 76% | 0.1608 | 0.635 | 1.173 | 0.59 |
| deepseek-v4.1-flash-1017/gate-app | 748 | 66 | 2 | 76% | 0.1476 | 0.582 | 1.073 | 0.538 |
| deepseek-v4.1-flash-1017/rules-first | 733 | 0 | 1 | 82% | 0.1483 | 0.585 | 1.14 | 0.601 |
| deepseek-v4.1-flash-1017/gate-rules-first | 667 | 66 | 1 | 81% | 0.1373 | 0.542 | 1.039 | 0.549 |
| deepseek-v4.1-flash-1017@cohere/app | 817 | 0 | 0 | 79% | 0.1259 | 0.497 | 0.747 | 0.486 |
| deepseek-v4.1-flash-1017@cohere/gate-app | 751 | 66 | 0 | 77% | 0.1163 | 0.459 | 0.683 | 0.443 |
| deepseek-v4.1-flash-1017@cohere/rules-first | 733 | 0 | 1 | 79% | 0.1241 | 0.49 | 0.728 | 0.487 |
| deepseek-v4.1-flash-1017@cohere/gate-rules-first | 667 | 66 | 1 | 79% | 0.1133 | 0.447 | 0.664 | 0.444 |
| deepseek-v4.1-flash-1017@sail/app | 820 | 0 | 0 | 70% | 0.0897 | 0.354 | 0.454 | 0.337 |
| deepseek-v4.1-flash-1017@sail/gate-app | 754 | 66 | 0 | 69% | 0.0823 | 0.325 | 0.415 | 0.308 |
| deepseek-v4.1-flash-1017@sail/rules-first | 733 | 0 | 1 | 72% | 0.088 | 0.347 | 0.444 | 0.337 |
| deepseek-v4.1-flash-1017@sail/gate-rules-first | 667 | 66 | 1 | 72% | 0.0804 | 0.317 | 0.405 | 0.307 |
| deepseek-v4.1-flash-1017@v1/app | 810 | 0 | 0 | 76% | 0.1553 | 0.613 | 1.095 | 0.591 |
| deepseek-v4.1-flash-1017@v1/gate-app | 744 | 66 | 0 | 75% | 0.1437 | 0.567 | 1.002 | 0.54 |
| deepseek-v4.1-flash-1017@v1/rules-first | 732 | 0 | 2 | 74% | 0.1551 | 0.612 | 1.056 | 0.591 |
| deepseek-v4.1-flash-1017@v1/gate-rules-first | 666 | 66 | 2 | 73% | 0.1424 | 0.562 | 0.962 | 0.54 |
| deepseek-v4.1-flash-1017@v2/app | 803 | 0 | 4 | 74% | 0.1483 | 0.585 | 0.965 | 0.584 |
| deepseek-v4.1-flash-1017@v2/gate-app | 738 | 66 | 3 | 73% | 0.1375 | 0.543 | 0.885 | 0.535 |
| deepseek-v4.1-flash-1017@v2/rules-first | 727 | 0 | 7 | 73% | 0.1464 | 0.578 | 0.927 | 0.578 |
| deepseek-v4.1-flash-1017@v2/gate-rules-first | 662 | 66 | 6 | 72% | 0.1344 | 0.53 | 0.847 | 0.529 |
| deepseek-v4.1-flash-1017@v3/app | 826 | 0 | 2 | 43% | 0.1581 | 0.624 | 0.755 | 0.606 |
| deepseek-v4.1-flash-1017@v3/gate-app | 761 | 66 | 1 | 43% | 0.1453 | 0.573 | 0.695 | 0.558 |
| deepseek-v4.1-flash-1017@v3/rules-first | 731 | 0 | 3 | 53% | 0.1447 | 0.571 | 0.713 | 0.581 |
| deepseek-v4.1-flash-1017@v3/gate-rules-first | 666 | 66 | 2 | 50% | 0.1345 | 0.531 | 0.653 | 0.532 |
| deepseek-v4.1-flash/app | 835 | 0 | 0 | 78% | 0.2271 | 0.897 | 1.695 | 0.846 |
| deepseek-v4.1-flash/gate-app | 769 | 66 | 0 | 76% | 0.2117 | 0.836 | 1.551 | 0.771 |
| deepseek-v4.1-flash/rules-first | 734 | 0 | 0 | 78% | 0.2222 | 0.877 | 1.632 | 0.861 |
| deepseek-v4.1-flash/gate-rules-first | 668 | 66 | 0 | 78% | 0.203 | 0.801 | 1.488 | 0.787 |
| ling-3.0-flash@ant/app | 904 | 0 | 0 | 66% | 0.0783 | 0.309 | 0.443 | 0.285 |
| ling-3.0-flash@ant/gate-app | 838 | 66 | 0 | 65% | 0.0725 | 0.286 | 0.407 | 0.261 |
| ling-3.0-flash@ant/rules-first | 734 | 0 | 0 | 71% | 0.0724 | 0.286 | 0.417 | 0.283 |
| ling-3.0-flash@ant/gate-rules-first | 668 | 66 | 0 | 71% | 0.0666 | 0.263 | 0.381 | 0.259 |
| qwen3.7-flash/app | 854 | 0 | 0 | 60% | 0.0977 | 0.386 | 0.516 | 0.336 |
| qwen3.7-flash/gate-app | 787 | 66 | 0 | 58% | 0.0903 | 0.357 | 0.472 | 0.307 |
| qwen3.7-flash/rules-first | 734 | 0 | 0 | 62% | 0.0937 | 0.37 | 0.496 | 0.335 |
| qwen3.7-flash/gate-rules-first | 668 | 66 | 0 | 62% | 0.0854 | 0.337 | 0.452 | 0.306 |
| hy3/app | 844 | 0 | 0 | 70% | 0.3129 | 1.235 | 1.751 | 1.133 |
| hy3/gate-app | 775 | 66 | 0 | 68% | 0.2888 | 1.14 | 1.601 | 1.035 |
| hy3/rules-first | 734 | 0 | 0 | 72% | 0.2993 | 1.181 | 1.676 | 1.124 |
| hy3/gate-rules-first | 668 | 66 | 0 | 72% | 0.2735 | 1.079 | 1.529 | 1.027 |
| hy4-flash/app | 800 | 0 | 2 | 12% | 0.2982 | 1.177 | 1.251 | 0.753 |
| hy4-flash/gate-app | 733 | 66 | 2 | 9% | 0.2767 | 1.092 | 1.142 | 0.687 |
| hy4-flash/rules-first | 728 | 0 | 6 | 12% | 0.2885 | 1.139 | 1.212 | 0.748 |
| hy4-flash/gate-rules-first | 662 | 66 | 6 | 8% | 0.2689 | 1.061 | 1.104 | 0.682 |

## Tokens per call (from the "ai" stage)

| Model | Fixed prompt tokens | Input tokens per syllable | Output tokens per syllable | Fixed output tokens |
|---|---|---|---|---|
| deepseek/deepseek-v4-flash | 1437 | 4.30 | 4.31 | 21 |
| deepseek/deepseek-v4.1-flash-1017 | 1438 | 4.30 | 4.31 | 20 |
| deepseek/deepseek-v4.1-flash-1017.cohere | 1438 | 4.30 | 4.31 | 21 |
| deepseek/deepseek-v4.1-flash-1017.sail | 1438 | 4.30 | 4.31 | 21 |
| deepseek/deepseek-v4.1-flash-1017.v1 | 1240 | 4.30 | 4.31 | 17 |
| deepseek/deepseek-v4.1-flash-1017.v2 | 939 | 4.30 | 4.31 | 16 |
| deepseek/deepseek-v4.1-flash-1017.v3 | 353 | 4.30 | 4.31 | 17 |
| deepseek/deepseek-v4.1-flash | 1438 | 4.30 | 4.31 | 20 |
| inclusionai/ling-3.0-flash.ant | 2022 | 8.82 | 8.38 | 48 |
| qwen/qwen3.7-flash | 1697 | 5.32 | 5.33 | 21 |
| tencent/hy3 | 1412 | 4.08 | 4.08 | 21 |
| tencent/hy4-flash | 1768 | 6.17 | 6.22 | 15 |
