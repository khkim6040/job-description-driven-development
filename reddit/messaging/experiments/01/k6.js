// Experiment 01 load, run inside the cluster by run.py: constant arrival rate on post-service and
// feed-service. setup() waits until LOAD_MS so the warm-up and the windows follow run.py's
// schedule. Each request is tagged with the one-minute window it started in (0 = warm-up), and a
// threshold that always passes on each window makes k6 report that window in the summary.
import http from 'k6/http';
import { sleep } from 'k6';

const num = (k) => Number(__ENV[k]);
const LOAD_MS = num('LOAD_MS');
const START_MS = num('START_MS');
const WINDOW_S = num('WINDOW_S');
const WINDOWS = num('WINDOWS');
const duration = `${Math.round((START_MS - LOAD_MS) / 1000) + WINDOWS * WINDOW_S}s`;

const thresholds = {};
for (let w = 0; w <= WINDOWS; w++) {
  for (const s of ['post', 'feed']) {
    thresholds[`http_req_duration{scenario:${s},window:${w}}`] = ['max>=0'];
    thresholds[`http_req_failed{scenario:${s},window:${w}}`] = ['rate>=0'];
  }
}

// VUs are allocated up front: a VU waits for its response, so a 1s stall at 1,000 rps needs
// about 1,000 of them, and allocating them mid-stall would drop requests instead.
const scenario = (exec, rate, vus) => ({
  executor: 'constant-arrival-rate', exec, rate, timeUnit: '1s', duration,
  preAllocatedVUs: vus, maxVUs: vus,
});

export const options = {
  discardResponseBodies: true,
  setupTimeout: '5m',
  summaryTrendStats: ['avg', 'p(50)', 'p(95)', 'p(99)', 'max', 'count'],
  scenarios: {
    post: scenario('post', num('POST_RPS'), num('POST_VUS')),
    feed: scenario('feed', num('FEED_RPS'), num('FEED_VUS')),
  },
  thresholds,
};

export function setup() {
  const wait = (LOAD_MS - Date.now()) / 1000;
  if (wait > 0) sleep(wait);
}

function tags() {
  const t = Date.now() - START_MS;
  return { tags: { window: String(t < 0 ? 0 : Math.floor(t / (WINDOW_S * 1000)) + 1) } };
}

export function post() {
  http.post('http://post-service:8080/posts', null, tags());
}

export function feed() {
  http.get('http://feed-service:8080/feed', tags());
}

export function handleSummary(data) {
  return { [`${__ENV.OUT}/k6-summary.json`]: JSON.stringify(data) };
}
