// k6 gRPC load test for the Karrot ML data platform demo.
//
// The thresholds are the posting's own numbers: p99 under 30ms and p99.9 under 50ms. They are
// asserted on grpc_req_duration, which k6 measures end to end (client -> gRPC -> Go -> Redis and
// back), while the service reports its own n-side percentiles at GET :8080/metrics.
//
// Run locally:
//   k6 run loadtest/k6-script.js
//   k6 run -e SINGLE_RPS=2000 -e BATCH_RPS=40 -e DURATION=5m loadtest/k6-script.js
// Through compose:
//   docker compose --profile loadtest run --rm k6
import grpc from 'k6/net/grpc';
import { check } from 'k6';

const GRPC_ADDR = __ENV.GRPC_ADDR || 'localhost:50051';
const PROTO_DIR = __ENV.PROTO_DIR || '../src/serving/proto';
const USER_POOL = Number(__ENV.USER_POOL || 5000);
const SINGLE_RPS = Number(__ENV.SINGLE_RPS || 400);
const BATCH_RPS = Number(__ENV.BATCH_RPS || 20);
const BATCH_USERS = Number(__ENV.BATCH_USERS || 20);
const DURATION = __ENV.DURATION || '2m';
const P99_BUDGET = Number(__ENV.P99_BUDGET || 30);
const P999_BUDGET = Number(__ENV.P999_BUDGET || 50);

const SERVICE = 'featurestore.v1.FeatureStoreService';

const client = new grpc.Client();
client.load([PROTO_DIR], 'feature_store.proto');

let connected = false;

function connect() {
  if (!connected) {
    client.connect(GRPC_ADDR, { plaintext: true });
    connected = true;
  }
  return client;
}

function userId() {
  // Local RNG on purpose: no jslib import, so the script also runs on an air-gapped machine.
  return `u-${1 + Math.floor(Math.random() * USER_POOL)}`;
}

export const options = {
  scenarios: {
    // One lookup per feed request: the shape the posting's 100K rps describes.
    features_single: {
      exec: 'singleRead',
      executor: 'constant-arrival-rate',
      rate: SINGLE_RPS,
      timeUnit: '1s',
      duration: DURATION,
      preAllocatedVUs: Math.max(10, Math.min(200, Math.ceil(SINGLE_RPS / 5))),
      maxVUs: Math.max(20, Math.min(500, SINGLE_RPS * 2)),
      tags: { scenario: 'single' },
    },
    // One lookup per page of candidates: the batch API.
    features_batch: {
      exec: 'batchRead',
      executor: 'constant-arrival-rate',
      rate: BATCH_RPS,
      timeUnit: '1s',
      duration: DURATION,
      preAllocatedVUs: Math.max(5, Math.min(50, Math.ceil(BATCH_RPS / 2))),
      maxVUs: Math.max(10, BATCH_RPS * 5),
      tags: { scenario: 'batch' },
    },
  },
  thresholds: {
    'grpc_req_duration{endpoint:features_single}': [`p(99)<${P99_BUDGET}`, `p(99.9)<${P999_BUDGET}`],
    'grpc_req_duration{endpoint:features_batch}': [`p(99)<${P99_BUDGET}`, `p(99.9)<${P999_BUDGET}`],
    checks: ['rate>0.99'],
  },
  summaryTrendStats: ['avg', 'min', 'med', 'p(90)', 'p(95)', 'p(99)', 'p(99.9)', 'max'],
};

export function singleRead() {
  const c = connect();
  const res = c.invoke(
    `${SERVICE}/GetFeatures`,
    { user_id: userId() },
    { tags: { endpoint: 'features_single' } },
  );
  check(res, {
    'single: rpc ok': (r) => r && r.status === grpc.StatusOK,
    // A miss is a valid answer (cold start), not a failure; only a broken response is.
    'single: has a features message': (r) => !!(r && r.message && r.message.features),
  });
}

export function batchRead() {
  const c = connect();
  const ids = [];
  for (let i = 0; i < BATCH_USERS; i++) {
    ids.push(userId());
  }
  const res = c.invoke(
    `${SERVICE}/BatchGetFeatures`,
    { user_ids: ids },
    { tags: { endpoint: 'features_batch' } },
  );
  check(res, {
    'batch: rpc ok': (r) => r && r.status === grpc.StatusOK,
    'batch: returns one feature per user': (r) =>
      !!(r && r.message && r.message.features && r.message.features.length === BATCH_USERS),
  });
}

export function handleSummary(data) {
  const latencyByEndpoint = Object.fromEntries(
    Object.entries(data.metrics)
      .filter(([name]) => name.startsWith('grpc_req_duration'))
      .map(([name, metric]) => [name, metric.values]),
  );
  const latency = data.metrics.grpc_req_duration;
  return {
    stdout: JSON.stringify(
      {
        requests: data.metrics.grpc_reqs ? data.metrics.grpc_reqs.values.count : undefined,
        latency,
        latencyByEndpoint,
        checks: data.metrics.checks,
        thresholdsByMetric: Object.fromEntries(
          Object.entries(data.metrics)
            .filter(([, metric]) => metric.thresholds)
            .map(([name, metric]) => [name, metric.thresholds]),
        ),
        failedThresholds: Object.entries(data.metrics)
          .filter(([, metric]) => metric.thresholds)
          .flatMap(([name, metric]) =>
            Object.entries(metric.thresholds)
              .filter(([, passed]) => !passed.ok)
              .map(([threshold]) => ({ metric: name, threshold })),
          ),
      },
      null,
      2,
    ),
  };
}
