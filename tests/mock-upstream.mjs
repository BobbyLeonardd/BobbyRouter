import { createServer } from "node:http";

/**
 * Mock 9router for integration tests. Emits OpenAI-shaped responses with usage
 * so metering can be verified without live provider credentials.
 * Port 20999.
 */
const server = createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    const json = body ? JSON.parse(body) : {};

    if (req.url?.startsWith("/v1/models")) {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          object: "list",
          data: [
            { id: "mock-small", object: "model", owned_by: "mock", context_length: 128000 },
            { id: "mock-large", object: "model", owned_by: "mock", context_length: 1000000 },
          ],
        }),
      );
      return;
    }

    if (json.stream) {
      res.writeHead(200, { "content-type": "text/event-stream" });
      const chunk = (o) => res.write(`data: ${JSON.stringify(o)}\n\n`);
      chunk({ id: "c1", object: "chat.completion.chunk", choices: [{ index: 0, delta: { content: "hel" } }] });
      chunk({ id: "c1", object: "chat.completion.chunk", choices: [{ index: 0, delta: { content: "lo" } }] });
      chunk({ id: "c1", object: "chat.completion.chunk", choices: [{ index: 0, delta: {}, finish_reason: "stop" }] });
      // Split the usage object across two writes on purpose.
      const usage = JSON.stringify({
        id: "c1",
        object: "chat.completion.chunk",
        choices: [],
        usage: { prompt_tokens: 1000, completion_tokens: 500 },
      });
      res.write(`data: ${usage.slice(0, 30)}`);
      res.write(`${usage.slice(30)}\n\n`);
      res.write("data: [DONE]\n\n");
      res.end();
      return;
    }

    res.writeHead(200, { "content-type": "application/json" });
    res.end(
      JSON.stringify({
        id: "chatcmpl-mock",
        object: "chat.completion",
        model: json.model ?? "mock-small",
        choices: [{ index: 0, message: { role: "assistant", content: "hello" }, finish_reason: "stop" }],
        usage: { prompt_tokens: 1000, completion_tokens: 500, total_tokens: 1500 },
      }),
    );
  });
});

server.listen(20999, "127.0.0.1", () => console.log("mock upstream on 20999"));
