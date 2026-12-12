import assert from "node:assert/strict";
import test from "node:test";
import { respond } from "../server/respond.mjs";

const report = {
  name: "report",
  description: "Ask a question.",
  strict: true,
  parameters: {
    type: "object",
    properties: { question: { type: "string" } },
    required: ["question"],
    additionalProperties: false,
  },
};
const request = {
  key: "test",
  model: "gpt-6.2-sol",
  instructions: "Use only the available tools.",
  input: JSON.stringify({ board: {}, marks: [], previous: [] }),
  tools: [{ type: "function", function: report }],
};
const item = {
  type: "function_call",
  name: "report",
  arguments: JSON.stringify({ question: "Which line?" }),
};
const result = { status: "completed", output: [item] };

test("one stateless Ultrafast decision returns ordered calls and the actual tier", async (t) => {
  const post = t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "https://api.openai.com/v1/responses");
    assert.equal(options.method, "POST");
    assert.equal(options.headers.Authorization, "Bearer test");
    assert.ok(options.signal instanceof AbortSignal);
    const body = JSON.parse(options.body);
    assert.deepEqual(body, {
      model: request.model,
      instructions: request.instructions,
      input: request.input,
      store: false,
      max_output_tokens: 1600,
      tool_choice: "required",
      parallel_tool_calls: true,
      service_tier: "ultrafast",
      reasoning: { effort: "low" },
      tools: [{ type: "function", ...report }],
    });
    return Response.json({
      ...result,
      service_tier: "ultrafast",
      output: [
        { type: "reasoning" },
        item,
        { ...item, arguments: '{"question":"Which voice?"}' },
      ],
    });
  });
  assert.deepEqual(await respond({ ...request, tier: "ultrafast" }), {
    calls: [
      { name: "report", args: { question: "Which line?" } },
      { name: "report", args: { question: "Which voice?" } },
    ],
    tier: "ultrafast",
  });
  assert.equal(post.mock.callCount(), 1);
});

test("standard and priority requests omit reasoning and reflect downgrades", async (t) => {
  const tiers = [];
  t.mock.method(globalThis, "fetch", async (_, { body }) => {
    const options = JSON.parse(body);
    tiers.push(options.service_tier);
    assert.equal(options.parallel_tool_calls, false);
    assert.ok(!("reasoning" in options));
    return Response.json({ ...result, service_tier: "default" });
  });
  for (const tier of [undefined, "priority"]) {
    const response = await respond({
      ...request,
      model: "gpt-4.1-mini",
      tier,
      parallel: false,
    });
    assert.equal(response.tier, "default");
  }
  assert.deepEqual(tiers, ["default", "priority"]);
});

test("reject partial plans, prose, unoffered calls and malformed arguments", async (t) => {
  let data;
  t.mock.method(globalThis, "fetch", async () => Response.json(data));
  for (data of [
    { ...result, status: "incomplete" },
    { ...result, output: [] },
    { ...result, output: [item, { type: "message" }] },
    { ...result, output: [{ ...item, name: "swap" }] },
    { ...result, output: [{ ...item, arguments: "{" }] },
    { ...result, output: [{ ...item, arguments: "[]" }] },
  ])
    await assert.rejects(respond(request));
});

test("an unavailable tier never retries and does not expose the response body", async (t) => {
  const post = t.mock.method(
    globalThis,
    "fetch",
    async () => new Response("private", { status: 403 }),
  );
  await assert.rejects(respond({ ...request, tier: "ultrafast" }), {
    message: "Agent returned 403",
    status: 403,
  });
  await assert.rejects(
    respond({ ...request, tier: "unavailable" }),
    /Unsupported/,
  );
  assert.equal(post.mock.callCount(), 1);
});

test("caller cancellation propagates through the request deadline", async (t) => {
  const controller = new AbortController();
  t.mock.method(globalThis, "fetch", async (_, { signal }) => {
    assert.notEqual(signal, controller.signal);
    controller.abort();
    signal.throwIfAborted();
  });
  await assert.rejects(respond({ ...request, signal: controller.signal }), {
    name: "AbortError",
  });
});
