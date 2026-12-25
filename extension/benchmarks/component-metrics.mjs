function counts(labels) {
  const frequencies = new Map();
  for (const label of labels) frequencies.set(label, 1 + (frequencies.get(label) ?? 0));
  return frequencies;
}

export function referenceMetrics(expected, actual) {
  const paths = [...expected.keys()].filter((path) => actual.has(path));
  if (!paths.length) return null;
  const gold = counts(paths.map((path) => expected.get(path)));
  const found = counts(paths.map((path) => actual.get(path)));
  const joint = counts(paths.map((path) => JSON.stringify([expected.get(path), actual.get(path)])));
  const n = paths.length;
  const choose2 = (value) => value * (value - 1) / 2;
  const pairs = (frequency) => [...frequency.values()].reduce((sum, size) => sum + choose2(size), 0);
  const expectedPairs = n > 1 ? pairs(gold) * pairs(found) / choose2(n) : 0;
  const maximum = (pairs(gold) + pairs(found)) / 2;
  const ari = maximum === expectedPairs ? 1 : (pairs(joint) - expectedPairs) / (maximum - expectedPairs);
  const entropy = (frequency) => [...frequency.values()].reduce((sum, size) => sum - size / n * Math.log(size / n), 0);
  const totalEntropy = entropy(gold) + entropy(found);
  let mutual = 0, precision = 0, recall = 0;
  for (const [key, size] of joint) {
    const [label, group] = JSON.parse(key);
    mutual += size / n * Math.log(size * n / (gold.get(label) * found.get(group)));
    precision += size / n * size / found.get(group);
    recall += size / n * size / gold.get(label);
  }
  return { ari, nmi: totalEntropy ? 2 * mutual / totalEntropy : 1, precision, recall,
    f1: 2 * precision * recall / (precision + recall), annotated: expected.size, scored: n,
    missing: [...expected.keys()].filter((path) => !actual.has(path)) };
}

export function graphMetrics(projection, labels) {
  const degree = new Map();
  const runtime = new Map(projection.units.map(({ path, runtime }) => [path, runtime]));
  const totals = new Map();
  const key = (path) => JSON.stringify([runtime.get(path), labels.get(path)]);
  const groupInternal = new Map();
  let inside = 0, total = 0;
  for (const { a, b, weight } of projection.links) {
    total += weight;
    const boundary = runtime.get(a);
    totals.set(boundary, (totals.get(boundary) ?? 0) + weight);
    if (key(a) === key(b)) {
      inside += weight;
      groupInternal.set(key(a), (groupInternal.get(key(a)) ?? 0) + weight);
    }
    for (const path of [a, b]) degree.set(key(path), (degree.get(key(path)) ?? 0) + weight);
  }
  if (!total) return { modularity: null, cohesion: null, coupling: null, projectedEdges: 0 };
  let modularity = 0;
  for (const [id, volume] of degree) {
    const boundaryWeight = totals.get(JSON.parse(id)[0]);
    modularity += ((groupInternal.get(id) ?? 0) / boundaryWeight - (volume / (2 * boundaryWeight)) ** 2) * boundaryWeight / total;
  }
  return { modularity, cohesion: inside / total, coupling: 1 - inside / total, projectedEdges: projection.links.length };
}

export function labelGroups(groups) {
  return new Map(groups.flatMap((paths, index) => paths.map((path) => [path, String(index)])));
}
