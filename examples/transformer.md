# What does “it” mean?

> The violin would not fit in the case because **it** was too small.

A reader can infer that the case was too small. Change *small* to *large* and the same pronoun points to the violin. How can a model use context to tell the difference?

## A question for each word

In a Transformer, each token produces a query, a key and a value. Think of a query as a question, a key as a label, and a value as the information behind that label.

```mermaid
flowchart LR
  A[Query] --> C[Compare]
  B[Keys] --> C
  C --> D[Softmax]
  D --> F[Weighted sum]
  E[Values] --> F
```

## From scores to weights

Here is a toy example with just two candidates. The scores are illustrative, not measurements from a model.

| Candidate | Score | Weight |
| :--- | ---: | ---: |
| violin | 1 | 12% |
| case | 3 | 88% |

To turn scores into positive weights that sum to one, apply softmax.

$$
w_i = \frac{e^{s_i}}{\sum_j e^{s_j}}
$$

```javascript
function softmax(scores) {
  const max = Math.max(...scores);
  const values = scores.map(score => Math.exp(score - max));
  const sum = values.reduce((a, b) => a + b, 0);
  return values.map(value => value / sum);
}
console.log(softmax([1, 3]));
```

## Try the other sentence

Switch the scores to `[3, 1]`. The weights trade places, so the output now contains more information from *violin*. A real model combines many such signals across layers. One attention head alone cannot tell us how the model resolved the pronoun.
