// One decision per request. The caller supplies a fresh snapshot, including
// any previous tool results, and owns validation of the proposed edits.
export async function respond({
  key,
  model,
  tier = "default",
  instructions,
  tools,
  input,
  signal,
  parallel = true,
}) {
  if (!["default", "priority", "ultrafast"].includes(tier))
    throw Error("Unsupported service tier");
  const deadline = AbortSignal.timeout(18_000);
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
    },
    signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
    body: JSON.stringify({
      model,
      service_tier: tier,
      reasoning: tier === "ultrafast" ? { effort: "low" } : undefined,
      store: false,
      max_output_tokens: 1600,
      instructions,
      input,
      tools: tools.map(({ type, function: spec }) => ({ type, ...spec })),
      parallel_tool_calls: parallel,
      tool_choice: "required",
    }),
  });
  if (!response.ok)
    throw Object.assign(Error("Agent returned " + response.status), {
      status: response.status,
    });

  const result = await response.json();
  if (result.status !== "completed" || !Array.isArray(result.output))
    throw Object.assign(Error("Agent response incomplete"), {
      code:
        result.incomplete_details?.reason === "max_output_tokens"
          ? "too_many_tokens"
          : "incomplete",
    });
  const calls = [];
  for (const item of result.output) {
    if (item.type === "reasoning") continue;
    if (
      item.type !== "function_call" ||
      (item.status && item.status !== "completed") ||
      !tools.some((tool) => tool.function.name === item.name)
    )
      throw Object.assign(Error("Unexpected agent output"), {
        code: "unexpected_tool",
      });
    const args = JSON.parse(item.arguments);
    if (!args || typeof args !== "object" || Array.isArray(args))
      throw Error("Invalid tool arguments");
    calls.push({ name: item.name, args });
  }
  if (!calls.length) throw Error("Missing agent tools");
  return { calls, tier: result.service_tier ?? null };
}
